import { retryAfterMs } from '../retry-after'
import { liveNumber, unavailableQuote, type LiveQuote } from './api'
import { domesticPriceAttribution, marketTimeKst } from './domestic-stock-quotes'
import { domesticCloseReplaced, nextDomesticCloseCheck } from './domestic-closes'
import { domesticDailySeconds } from './domestic-stock-history-format'
import {
  domesticMinutePageSize, domesticSourceNames, domesticStockNames, parseMinuteBars, validDomesticNumber,
  validDomesticStamp, type SampledCandle,
} from './domestic-stock-view-format'
import { marketOrigin } from './http'
import { subscribeTabView, tabStreamSupported } from './tab-stream'

/**
 * The seven domestic KRW rows (list) and one instrument's rows and bars (detail), carried by the
 * tab's websocket views `domestic-krw` and `domestic-krw:<instrument>`. Without the socket, or
 * while a view is refused, subscribers fall back to polling the in-memory JSON list. The dedicated
 * SSE streams were removed on 2026-12-18.
 */

type DisplayPrice = {
  sourceInstrument: string
  state: 'available' | 'delayed'; value: string; asOf: string; expiresAt: string; fxObservedAt: string
  fxSource?: 'open_exchange_rates'
  closesAt: string | null; baselineKrw: string | null; absolute: string | null; percent: string | null; basisFxSource: 'provider' | 'manual' | null
  /** The server sent this comparison with its last display, judged by its own holiday calendar. */
  serverKept?: true
}
type Comparison = { closesAt: string; baselineKrw: string; absolute: string; percent: string; basisFxSource: 'provider' | 'manual' }
type LastDisplay = Pick<DisplayPrice, 'sourceInstrument' | 'value' | 'asOf' | 'fxObservedAt' | 'fxSource'> & { state: 'retained'; comparison: Comparison | null }
type DisplayRows = Map<string, DisplayPrice | LastDisplay | null>
type Series = Record<string, SampledCandle[]>
type Listener = (quotes: Record<string, LiveQuote>) => void
type Subscriber = { notify: Listener; fallback?: (active: boolean) => void }
const maxFrameSize = 65_536
// The JSON list fallback: 3-5 s while it answers, doubling up to 30 s while it fails.
export const domesticSnapshotPath = '/api/v1/market-display/domestic-krw/quotes'
export const domesticSnapshotPollMs = 4_000
const maxSnapshotBackoffMs = 30_000
// Without the socket capability, check it again after this long (the capability is cached 5 min).
const capabilityRecheckMs = 60_000
// A detail view whose source changed is read again after this long; a repeat within a minute waits longer.
const sourceRereadMs = 1_000, repeatedRereadMs = 10_000

function sameBar(a: SampledCandle, b: SampledCandle) {
  return a.time === b.time && a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close
    && a.approximate === b.approximate && a.volume === b.volume
}

function mergeBars(previous: SampledCandle[], update: SampledCandle[], limit: number) {
  if (update.every(bar => previous.some(old => sameBar(old, bar)))) return previous
  const merged = new Map([...previous, ...update].map(bar => [bar.time, bar]))
  return [...merged.values()].sort((a, b) => a.time - b.time).slice(-limit)
}

// All validated timestamps here are UTC. Preserve the publisher's sub-millisecond precision.
function utcInstantKey(stamp: string) {
  const [seconds, fraction = ''] = stamp.replace(/(?:Z|\+00:00)$/, '').split('.')
  return seconds + fraction.padEnd(9, '0')
}

function hourlyCloseComparison(raw: unknown, price: Pick<DisplayPrice, 'asOf' | 'fxObservedAt' | 'fxSource'> & { closesAt?: string | null }): Comparison | null {
  if (price.fxSource !== 'open_exchange_rates' || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { fxSource, fxPublishedAt, closesAt, baselineKrw, absolute, percent, basisFxSource } = raw as Record<string, unknown>
  if (fxSource !== price.fxSource || basisFxSource !== 'provider' || !validDomesticStamp(fxPublishedAt) ||
      !validDomesticStamp(closesAt) || !validDomesticNumber(baselineKrw, true) ||
      !validDomesticNumber(absolute) || !validDomesticNumber(percent)) return null
  const published = utcInstantKey(fxPublishedAt), close = utcInstantKey(closesAt)
  if (published !== utcInstantKey(price.fxObservedAt) || close < published || close > utcInstantKey(price.asOf) ||
      (price.closesAt && close < utcInstantKey(price.closesAt))) return null
  return { closesAt, baselineKrw, absolute, percent, basisFxSource } as const
}

/** Optional on a last display. Anything incomplete reads as absent, so the price still shows. */
function lastComparison(raw: object, asOf: string): Comparison | null {
  const { closesAt, baselineKrw, absolute, percent, basisFxSource } = raw as Record<string, unknown>
  if (!validDomesticStamp(closesAt) || Date.parse(closesAt) > Date.parse(asOf) || !validDomesticNumber(baselineKrw, true) ||
      !validDomesticNumber(absolute) || !validDomesticNumber(percent) || (basisFxSource !== 'provider' && basisFxSource !== 'manual')) return null
  return { closesAt, baselineKrw, absolute, percent, basisFxSource }
}

function readRows(items: unknown, now: number, expected: Set<string>, full: boolean) {
  if (!Array.isArray(items) || items.length > expected.size || (full && items.length !== expected.size)) {
    throw new Error('Invalid domestic quote packet')
  }
  const seen: DisplayRows = new Map(), sources = new Map<string, string>()
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid domestic quote')
    const row: Record<string, unknown> = item
    const { instrumentId, sourceInstrument, state, value, asOf, expiresAt, fxObservedAt,
      closesAt, baselineKrw, absolute, percent, basisFxSource } = row
    if (typeof instrumentId !== 'string' || typeof sourceInstrument !== 'string' ||
        !expected.has(instrumentId) || !domesticSourceNames(instrumentId).includes(sourceInstrument) || seen.has(instrumentId)) {
      throw new Error('Invalid domestic instrument')
    }
    sources.set(instrumentId, sourceInstrument)
    if (row.displayInvalidated === true) { seen.set(instrumentId, null); continue }
    if (state === 'unavailable') {
      const last = row.lastDisplay
      if (last && typeof last === 'object' && 'usage' in last && last.usage === 'display_only'
          && 'value' in last && validDomesticNumber(last.value, true)
          && 'asOf' in last && validDomesticStamp(last.asOf) && Date.parse(last.asOf) <= now
          && 'fxObservedAt' in last && validDomesticStamp(last.fxObservedAt) && Date.parse(last.fxObservedAt) <= now) {
        const display = { sourceInstrument, value: last.value, asOf: last.asOf, fxObservedAt: last.fxObservedAt,
          ...('fxSource' in last && last.fxSource === 'open_exchange_rates' && { fxSource: last.fxSource }) } satisfies Partial<LastDisplay>
        const legacy = lastComparison(last, last.asOf)
        // Just after a close only the hourly comparison is with it, as on a live row.
        const hourly = 'hourlyComparison' in last
          ? hourlyCloseComparison(last.hourlyComparison, { ...display, closesAt: legacy?.closesAt }) : null
        seen.set(instrumentId, { state: 'retained', ...display, comparison: hourly ?? legacy })
      } else seen.set(instrumentId, null)
      continue
    }
    if ((state !== 'available' && state !== 'delayed') || !validDomesticNumber(value, true) ||
        !validDomesticStamp(asOf) || !validDomesticStamp(expiresAt) || !validDomesticStamp(fxObservedAt)) {
      throw new Error('Invalid domestic quote')
    }
    const observed = Date.parse(asOf), deadline = Date.parse(expiresAt), fxAt = Date.parse(fxObservedAt)
    if (observed > now || fxAt > now || deadline <= observed || deadline - observed > (state === 'delayed' ? 300_000 : 60_000)) {
      throw new Error('Invalid domestic quote timestamp')
    }
    const { fxSource, fxTimeKind } = row
    if ((fxSource !== undefined || fxTimeKind !== undefined) &&
        !(state === 'delayed' && fxSource === 'open_exchange_rates' && fxTimeKind === 'published_at')) {
      seen.set(instrumentId, null)
      continue
    }
    const price = { sourceInstrument, state, value, asOf, expiresAt, fxObservedAt, fxSource } satisfies Partial<DisplayPrice>
    let current: DisplayPrice = { ...price, closesAt: null, baselineKrw: null, absolute: null, percent: null, basisFxSource: null }
    if ([closesAt, baselineKrw, absolute, percent, basisFxSource].some(field => field !== undefined)) {
      if (!validDomesticStamp(closesAt) || Date.parse(closesAt) > Math.min(observed, fxAt) ||
          !validDomesticNumber(baselineKrw, true) || !validDomesticNumber(absolute) || !validDomesticNumber(percent) ||
          (basisFxSource !== 'provider' && basisFxSource !== 'manual')) throw new Error('Invalid domestic comparison')
      current = { ...price, closesAt, baselineKrw, absolute, percent, basisFxSource }
    }
    const hourly = hourlyCloseComparison(row.hourlyComparison, current)
    seen.set(instrumentId, hourly ? { ...current, ...hourly } : current)
  }
  return { rows: seen, sources }
}

const comparisonReplaced = (price: DisplayPrice, now: number) =>
  !price.closesAt || (!price.serverKept && domesticCloseReplaced(price.closesAt, price.asOf, now))

// The last price with a comparison, shared by the list and detail feeds so both keep the same one.
const compared = new Map<string, DisplayPrice>()
// When the book is quiet the API sends `unavailable` with only the last display. While that is
// exactly the price already shown, it is still the current price, so its comparison stays for as
// long as it does. A withdrawal, another value, time or FX observation, or a new close clears it.
function holdComparison(next: DisplayRows, shown: DisplayRows, now: number) {
  for (const [id, row] of next) {
    if (row?.state !== 'retained') {
      if (row && row.percent !== null) compared.set(id, row)
      else compared.delete(id)
      continue
    }
    // A comparison the server sent and then left out is withdrawn, so that row is not a source.
    const last = [shown.get(id), compared.get(id)].find((price): price is DisplayPrice =>
      !!price && price.state !== 'retained' && !price.serverKept && price.percent !== null && price.sourceInstrument === row.sourceInstrument && price.value === row.value && price.asOf === row.asOf
      && price.fxObservedAt === row.fxObservedAt && price.fxSource === row.fxSource)
    const { comparison, ...display } = row
    const held: DisplayPrice | null = comparison ? { ...display, expiresAt: last?.expiresAt ?? row.asOf, ...comparison, state: 'delayed', serverKept: true }
      : last ? { ...last, state: 'delayed' } : null
    if (held && !comparisonReplaced(held, now)) next.set(id, held)
  }
}

function readSeriesField(raw: unknown, source: string) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== 1 || !Object.hasOwn(raw, source)) {
    throw new Error('Invalid domestic bar source')
  }
  return (raw as Record<string, unknown>)[source]
}

function dailyValid(bars: Series, now: number) {
  const today = Math.floor(now / (domesticDailySeconds * 1000)) * domesticDailySeconds
  return Object.values(bars).every(series => series.every(bar => bar.time === today || bar.time === today - domesticDailySeconds))
}

function createFeed(instrument?: string, onEmpty?: () => void, poll = false) {
  const expected = new Set([...domesticStockNames.keys()].filter(id => !instrument || id === instrument))
  const listeners = new Set<Subscriber>()
  let rows: DisplayRows = new Map()
  // The contract each row came from last; the bars held here are always of the same one.
  let sources = new Map<string, string>()
  let sourceChangedAt = 0
  let bars: Series = {}
  let dailyBars: Series = {}
  let quotes: Record<string, LiveQuote> = {}
  let connection: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  let teardown: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let hasSnapshot = false
  let fallbackActive = false
  // The view rides the tab-wide socket. While the socket is missing or refuses the view, the
  // subscribers' fallback (the JSON list) stands in.
  let detachView: (() => void) | undefined
  let viewRefused = false

  function setFallback(active: boolean) {
    if (fallbackActive === active) return
    fallbackActive = active
    for (const listener of listeners) listener.fallback?.(active)
  }

  function publish(changed = new Set(expected)) {
    clearTimeout(expiry)
    if (!hasSnapshot || fallbackActive) return
    const now = Date.now()
    let nextExpiry = Infinity
    const updated: Record<string, LiveQuote> = {}
    for (const id of expected) {
      const sourceInstrument = sources.get(id)
      if (!sourceInstrument) continue
      const row = rows.get(id)
      const current = row && row.state !== 'retained' ? row : null
      const deadline = current ? Date.parse(current.expiresAt) : 0
      if (deadline > now) nextExpiry = Math.min(nextExpiry, deadline)
      // A price past its deadline stays the last display, with its comparison until a new close.
      const kept = current && deadline <= now && !poll && !comparisonReplaced(current, now) ? current : null
      if (kept && !kept.serverKept) nextExpiry = Math.min(nextExpiry, nextDomesticCloseCheck(kept.asOf, now))
      const shown = quotes[id]
      if (!changed.has(id) && !(deadline <= now && (shown?.displayExpiresAt || (!kept && shown?.percent != null)))) continue
      const market = {
        sourceInstrument, sampledBars: bars[sourceInstrument], dailyBars: dailyBars[sourceInstrument],
        // The polled list keeps the fallback display: stored charts, no retained last price.
        ...(!poll && { unifiedStream: true as const }),
        fxSource: row?.fxSource, fxObservedAt: row?.fxObservedAt ?? null, closesAt: current?.closesAt ?? null,
        baselineKrw: current?.baselineKrw ?? null, basisFxSource: current?.basisFxSource ?? null,
      }
      const closeNotes: string[] = []
      if (current?.baselineKrw && current.closesAt) {
        closeNotes.push(`마감 기준: ${marketTimeKst(current.closesAt)} · ${liveNumber(current.baselineKrw, 0)}원`)
        if (current.basisFxSource === 'manual') closeNotes.push('마감 기준가에는 수동 지정 환율을 적용했습니다.')
      }
      const unavailable = { ...unavailableQuote('unavailable'), currency: 'KRW', domesticMarket: market }
      if (!row || row.state === 'retained' || deadline <= now) {
        if (poll || !row) { updated[id] = unavailable; continue }
        const { source, sourceUrl } = domesticPriceAttribution(sourceInstrument.startsWith('hyperliquid:'), row.fxSource)
        updated[id] = {
          ...unavailable, status: 'delayed', delayed: true, value: row.value, asOf: row.asOf, source, sourceUrl,
          ...(kept && { absolute: kept.absolute, percent: kept.percent, comparison: '마감 대비', sessionCloseComparison: true, notices: closeNotes, comparisonNotices: closeNotes }),
          domesticMarket: { ...market, lastDisplayOnly: true, ...(!kept && { baselineKrw: null, closesAt: null, basisFxSource: null }) },
        }
        continue
      }
      const hyperliquid = sourceInstrument.startsWith('hyperliquid:')
      const { formula, source, sourceUrl, timeLabel } = domesticPriceAttribution(hyperliquid, row.fxSource)
      const notes = [formula, `${timeLabel}: ${marketTimeKst(row.fxObservedAt)}`, ...closeNotes]
      const delayed = row.state === 'delayed'
      updated[id] = {
        ...unavailable, status: delayed ? 'delayed' : 'single_market', delayed,
        value: row.value, asOf: row.asOf, displayExpiresAt: row.expiresAt,
        absolute: row.absolute, percent: row.percent, comparison: '마감 대비', sessionCloseComparison: row.percent !== null,
        source, sourceUrl,
        notices: notes, comparisonNotices: notes,
      }
    }
    if (Object.keys(updated).length) {
      quotes = { ...quotes, ...updated }
      for (const listener of listeners) listener.notify(updated)
    }
    if (listeners.size && Number.isFinite(nextExpiry)) {
      expiry = setTimeout(() => publish(new Set()), Math.max(0, nextExpiry - Date.now()))
    }
  }

  /** False when a detail view's source changed between snapshots: nothing is applied, and the view must be read again. */
  function receivePacket(json: unknown, snapshot: boolean) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('Invalid domestic stream packet')
    const packet = json as Record<string, unknown>
    const now = Date.now()
    const { rows: nextRows, sources: nextSources } = readRows(packet.items, now, expected, snapshot)
    const detailSource = instrument && (nextSources.get(instrument) ?? sources.get(instrument))
    // A partial frame cannot replace the earlier source's bars, only a snapshot can.
    if (!snapshot && detailSource && detailSource !== sources.get(instrument)) return false
    holdComparison(nextRows, rows, now)
    const changed = new Set(nextRows.keys())
    let nextBars = snapshot ? {} : bars
    let nextDays = snapshot ? {} : dailyBars
    const max = snapshot ? domesticMinutePageSize : 2

    if (detailSource && instrument) {
      const previous = nextBars[detailSource] ?? []
      if ('bars' in packet) {
        const flags = 'approximate' in packet ? readSeriesField(packet.approximate, detailSource) : undefined
        if ('approximate' in packet && !Array.isArray(flags)) throw new Error('Invalid approximation flags')
        const volumes = packet.volumes && typeof packet.volumes === 'object' && Object.hasOwn(packet.volumes, detailSource)
          ? (packet.volumes as Record<string, unknown>)[detailSource] : undefined
        const incoming = parseMinuteBars(readSeriesField(packet.bars, detailSource), now, max, flags, volumes)
        if (!incoming) throw new Error('Invalid domestic bars')
        const update = !snapshot && !('approximate' in packet)
          ? incoming.map(bar => previous.some(old => old.time === bar.time && old.approximate) ? { ...bar, approximate: true as const } : bar)
          : incoming
        nextBars = { [detailSource]: mergeBars(previous, update, domesticMinutePageSize) }
        changed.add(instrument)
      } else if ('approximate' in packet) {
        const flags = readSeriesField(packet.approximate, detailSource)
        const end = previous.slice(-2)
        if (!Array.isArray(flags) || flags.length > end.length || new Set(flags).size !== flags.length ||
            flags.some(time => !end.some(bar => bar.time === time))) throw new Error('Invalid approximation flags')
        nextBars = { [detailSource]: mergeBars(previous, end.map(bar => ({
          ...bar, approximate: flags.includes(bar.time) ? true as const : undefined,
        })), domesticMinutePageSize) }
        changed.add(instrument)
      } else if (snapshot) throw new Error('Missing domestic bars')
      if ('dailyBars' in packet) {
        const update = parseMinuteBars(readSeriesField(packet.dailyBars, detailSource), now, 2)
        if (!update || !dailyValid({ [detailSource]: update }, now)) throw new Error('Invalid domestic daily bars')
        const earliest = (Math.floor(now / (domesticDailySeconds * 1000)) - 1) * domesticDailySeconds
        nextDays = { [detailSource]: update.length
          ? mergeBars((nextDays[detailSource] ?? []).filter(bar => bar.time >= earliest), update, 2) : [] }
        changed.add(instrument)
      }
    } else if (['bars', 'approximate', 'dailyBars'].some(field => field in packet)) {
      throw new Error('Unexpected bars in domestic list')
    }

    rows = snapshot ? nextRows : new Map([...rows, ...nextRows])
    sources = new Map([...sources, ...nextSources])
    bars = nextBars
    dailyBars = nextDays
    hasSnapshot = true
    setFallback(false)
    publish(changed)
    return true
  }

  /** Resubscribes for a fresh snapshot of this view. */
  function reread(delay: number) {
    detachView?.()
    detachView = undefined
    clearTimeout(retry)
    if (listeners.size) retry = setTimeout(connect, delay)
  }

  function attachView() {
    if (detachView) return
    const view = instrument ? `domestic-krw:${instrument}` : 'domestic-krw'
    let ready = false
    detachView = subscribeTabView(view, {
      frame(snapshot, data) {
        if (!snapshot && (!ready || viewRefused)) return
        if (viewRefused) {
          // The view is served again; its frame ends the fallback.
          viewRefused = false
          clearTimeout(retry)
        }
        try {
          ready = receivePacket(data, snapshot)
          failures = 0
          if (!ready) {
            const now = Date.now()
            reread(now - sourceChangedAt < 60_000 ? repeatedRereadMs : sourceRereadMs)
            sourceChangedAt = now
          }
        } catch {
          ready = false
          reread(Math.min(30_000, 3000 * 2 ** Math.min(failures++, 4)))
        }
      },
      unavailable() {
        ready = false
        if (viewRefused) return
        viewRefused = true
        clearTimeout(retry)
        if (listeners.size && !document.hidden) retry = setTimeout(connect, 0)
      },
      down() {
        ready = false
        publish()
        if (!viewRefused && !hasSnapshot) setFallback(true)
      },
      disabled() {
        ready = false
        detachView?.()
        detachView = undefined
        viewRefused = false
        clearTimeout(retry)
        if (listeners.size && !document.hidden) retry = setTimeout(connect, 0)
      },
    })
  }

  // One read of the in-memory list; the next read follows its outcome.
  async function readSnapshot() {
    const controller = new AbortController()
    connection = controller
    let delay = domesticSnapshotPollMs
    try {
      const response = await fetch(new URL(domesticSnapshotPath, marketOrigin ?? undefined), {
        headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-cache',
        referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4_000)]),
      })
      if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
        const wait = retryAfterMs(response.headers.get('Retry-After'))
        await response.body?.cancel()
        delay = Math.max(wait ?? 0, Math.min(maxSnapshotBackoffMs, domesticSnapshotPollMs * 2 ** Math.min(++failures, 3)))
        return
      }
      const text = await response.text()
      if (text.length > maxFrameSize) throw new Error('Oversized domestic snapshot')
      const packet: unknown = JSON.parse(text)
      const { v, view, snapshot, data } = packet && typeof packet === 'object' ? packet as Record<string, unknown> : {}
      if (v !== 1 || view !== 'domestic-krw' || snapshot !== true) throw new Error('Invalid domestic snapshot')
      if (connection !== controller) return
      receivePacket(data, true)
      failures = 0
    } catch {
      delay = Math.min(maxSnapshotBackoffMs, domesticSnapshotPollMs * 2 ** Math.min(++failures, 3))
    } finally {
      if (connection === controller) {
        connection = undefined
        publish(new Set())
        if (listeners.size && !document.hidden) retry = setTimeout(connect, delay)
      }
    }
  }

  async function connect() {
    if (!listeners.size || document.hidden || connection) return
    if (poll) return readSnapshot()
    if (!viewRefused && await tabStreamSupported()) {
      if (listeners.size && !document.hidden && !viewRefused) attachView()
      return
    }
    if (!listeners.size || document.hidden) return
    // No socket, or the view is refused: the JSON list stands in until the view is served again.
    setFallback(true)
    if (!viewRefused) { clearTimeout(retry); retry = setTimeout(connect, capabilityRecheckMs) }
  }

  function visibility() {
    clearTimeout(retry)
    if (document.hidden) {
      const current = connection
      connection = undefined
      current?.abort()
    } else {
      publish()
      retry = setTimeout(connect, 0)
    }
  }

  return (notify: Listener, fallback?: Subscriber['fallback']) => {
    clearTimeout(teardown)
    if (!listeners.size) {
      document.addEventListener('visibilitychange', visibility)
      if (!connection) { clearTimeout(retry); retry = setTimeout(connect, 0) }
    }
    const subscriber = { notify, fallback }
    listeners.add(subscriber)
    if (fallbackActive) fallback?.(true)
    if (hasSnapshot && !fallbackActive) {
      publish(new Set())
      notify(quotes)
    }
    return () => {
      listeners.delete(subscriber)
      if (listeners.size) return
      teardown = setTimeout(() => {
        document.removeEventListener('visibilitychange', visibility)
        clearTimeout(retry)
        clearTimeout(expiry)
        const current = connection
        connection = undefined
        current?.abort()
        detachView?.()
        detachView = undefined
        viewRefused = false
        failures = 0
        rows = new Map()
        sources = new Map()
        bars = {}
        dailyBars = {}
        quotes = {}
        hasSnapshot = false
        fallbackActive = false
        onEmpty?.()
      }, 0)
    }
  }
}

/** Polls the in-memory JSON list: the fallback while the display socket cannot serve a view. */
export const subscribeDomesticKrwSnapshot = createFeed(undefined, undefined, true)
const unifiedFeeds = new Map<string, ReturnType<typeof createFeed>>()
export function subscribeDomesticKrwStream(notify: Listener, fallback: NonNullable<Subscriber['fallback']>, instrument?: string) {
  const key = instrument ?? ''
  let subscribe = unifiedFeeds.get(key)
  if (!subscribe) {
    subscribe = createFeed(instrument, () => unifiedFeeds.delete(key))
    unifiedFeeds.set(key, subscribe)
  }
  return subscribe(notify, fallback)
}
