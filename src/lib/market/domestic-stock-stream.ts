import { apiOrigin } from '../auth/client'
import { retryAfterMs } from '../retry-after'
import { liveNumber, unavailableQuote, type LiveQuote } from './api'
import { domesticPriceAttribution, marketTimeKst } from './domestic-stock-quotes'
import { domesticDailySeconds } from './domestic-stock-history-format'
import {
  domesticKrwSources, domesticKrwStreamPath, domesticMinutePageSize, domesticStockStreamPath, hyperliquidDomesticInstruments,
  hyperliquidDomesticSource, parseDomesticStockBars, parseMinuteBars, publicDomesticKrwStreamPath, validDomesticNumber,
  validDomesticStamp, type SampledCandle,
} from './domestic-stock-view-format'
import { fetchMarketView } from './fetch-market-view'
import { marketOrigin } from './http'
import { subscribeTabView, tabStreamSupported } from './tab-stream'

type DisplayPrice = {
  state: 'available' | 'delayed'; value: string; asOf: string; expiresAt: string; fxObservedAt: string
  fxSource?: 'open_exchange_rates'
  closesAt: string | null; baselineKrw: string | null; absolute: string | null; percent: string | null; basisFxSource: 'provider' | 'manual' | null
}
type LastDisplay = Pick<DisplayPrice, 'value' | 'asOf' | 'fxObservedAt' | 'fxSource'> & { state: 'retained' }
type DisplayRows = Map<string, DisplayPrice | LastDisplay | null>
type Series = Record<string, SampledCandle[]>
type Listener = (quotes: Record<string, LiveQuote>) => void
type Subscriber = { notify: Listener; fallback?: (active: boolean) => void }
const maxFrameSize = 65_536
// The JSON list fallback: 3-5 s while it answers, doubling up to 30 s while it fails.
export const domesticSnapshotPath = '/api/v1/market-display/domestic-krw/quotes'
export const domesticSnapshotPollMs = 4_000
const maxSnapshotBackoffMs = 30_000
// The domestic list, detail, and legacy streams share one server-side connection budget.
let nextStreamAttemptAt = 0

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

function hourlyCloseComparison(raw: unknown, price: DisplayPrice) {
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

function readRows(items: unknown, now: number, expected: Map<string, string>, full: boolean, unified: boolean): DisplayRows {
  if (!Array.isArray(items) || items.length > expected.size || (full && items.length !== expected.size)) {
    throw new Error('Invalid domestic quote packet')
  }
  const seen: DisplayRows = new Map()
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid domestic quote')
    const row: Record<string, unknown> = item
    const { instrumentId, sourceInstrument, state, value, asOf, expiresAt, fxObservedAt,
      closesAt, baselineKrw, absolute, percent, basisFxSource } = row
    if (typeof instrumentId !== 'string' || typeof sourceInstrument !== 'string' ||
        sourceInstrument !== expected.get(instrumentId) || seen.has(instrumentId)) {
      throw new Error('Invalid domestic instrument')
    }
    if (unified && row.displayInvalidated === true) { seen.set(instrumentId, null); continue }
    if (state === 'unavailable') {
      const last = unified ? row.lastDisplay : undefined
      if (last && typeof last === 'object' && 'usage' in last && last.usage === 'display_only'
          && 'value' in last && validDomesticNumber(last.value, true)
          && 'asOf' in last && validDomesticStamp(last.asOf) && Date.parse(last.asOf) <= now
          && 'fxObservedAt' in last && validDomesticStamp(last.fxObservedAt) && Date.parse(last.fxObservedAt) <= now) {
        seen.set(instrumentId, { state: 'retained', value: last.value, asOf: last.asOf, fxObservedAt: last.fxObservedAt,
          ...('fxSource' in last && last.fxSource === 'open_exchange_rates' && { fxSource: last.fxSource }),
        })
      } else seen.set(instrumentId, null)
      continue
    }
    if ((state !== 'available' && !(unified && state === 'delayed')) || !validDomesticNumber(value, true) ||
        !validDomesticStamp(asOf) || !validDomesticStamp(expiresAt) || !validDomesticStamp(fxObservedAt)) {
      throw new Error('Invalid domestic quote')
    }
    const observed = Date.parse(asOf), deadline = Date.parse(expiresAt), fxAt = Date.parse(fxObservedAt)
    if (observed > now || fxAt > now || deadline <= observed || deadline - observed > (state === 'delayed' ? 300_000 : 60_000)) {
      throw new Error('Invalid domestic quote timestamp')
    }
    const { fxSource, fxTimeKind } = row
    if ((fxSource !== undefined || fxTimeKind !== undefined) &&
        !(unified && state === 'delayed' && fxSource === 'open_exchange_rates' && fxTimeKind === 'published_at')) {
      seen.set(instrumentId, null)
      continue
    }
    const price = { state, value, asOf, expiresAt, fxObservedAt, fxSource } satisfies Partial<DisplayPrice>
    let current: DisplayPrice = { ...price, closesAt: null, baselineKrw: null, absolute: null, percent: null, basisFxSource: null }
    if ([closesAt, baselineKrw, absolute, percent, basisFxSource].some(field => field !== undefined)) {
      if (!validDomesticStamp(closesAt) || Date.parse(closesAt) > Math.min(observed, fxAt) ||
          !validDomesticNumber(baselineKrw, true) || !validDomesticNumber(absolute) || !validDomesticNumber(percent) ||
          (basisFxSource !== 'provider' && basisFxSource !== 'manual')) throw new Error('Invalid domestic comparison')
      current = { ...price, closesAt, baselineKrw, absolute, percent, basisFxSource }
    }
    const hourly = unified && hyperliquidDomesticSource(instrumentId) === sourceInstrument
      ? hourlyCloseComparison(row.hourlyComparison, current) : null
    seen.set(instrumentId, hourly ? { ...current, ...hourly } : current)
  }
  return seen
}

// An older API sends a brief Binance input-timing pause as `unavailable` with only the last
// display. When that display is exactly the price already shown with a comparison, keep the
// comparison as delayed until the price's own deadline (at most a minute after it was observed).
// Any other value, time or FX observation clears it, as before.
const comparisonHoldMs = 60_000
function holdComparison(next: DisplayRows, shown: DisplayRows, now: number) {
  for (const [id, row] of next) {
    const last = shown.get(id)
    if (row?.state !== 'retained' || !last || last.state === 'retained' || last.percent === null) continue
    if (row.value !== last.value || row.asOf !== last.asOf || row.fxObservedAt !== last.fxObservedAt ||
        row.fxSource !== last.fxSource) continue
    if (now - Date.parse(last.asOf) >= comparisonHoldMs || Date.parse(last.expiresAt) <= now) continue
    next.set(id, { ...last, state: 'delayed' })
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

function createFeed(unified: boolean, instrument?: string, onEmpty?: () => void, poll = false) {
  const expected = new Map([...domesticKrwSources].filter(([id]) => instrument ? id === instrument : unified || hyperliquidDomesticInstruments.includes(id)))
  const detailSource = instrument ? expected.get(instrument) : undefined
  const suffix = instrument ? '?' + new URLSearchParams({ instrument }) : ''
  const listeners = new Set<Subscriber>()
  let rows: DisplayRows = new Map()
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
  // The domestic-krw contract rides the tab-wide stream where the API offers it. The dedicated
  // stream remains the transport while the tab stream refuses this view.
  let detachView: (() => void) | undefined
  let viewRefused = false

  function setFallback(active: boolean) {
    if (fallbackActive === active) return
    fallbackActive = active
    for (const listener of listeners) listener.fallback?.(active)
  }

  function publish(changed = new Set(expected.keys())) {
    clearTimeout(expiry)
    if (!hasSnapshot || fallbackActive) return
    const now = Date.now()
    let nextExpiry = Infinity
    const updated: Record<string, LiveQuote> = {}
    for (const [id, sourceInstrument] of expected) {
      const row = rows.get(id)
      const current = row && row.state !== 'retained' ? row : null
      const deadline = current ? Date.parse(current.expiresAt) : 0
      if (deadline > now) nextExpiry = Math.min(nextExpiry, deadline)
      if (!changed.has(id) && !(deadline <= now && quotes[id]?.displayExpiresAt)) continue
      const market = {
        sourceInstrument, sampledBars: bars[sourceInstrument], dailyBars: dailyBars[sourceInstrument],
        // The polled list keeps the fallback display: stored charts, no retained last price.
        ...(unified && !poll && { unifiedStream: true as const }),
        fxSource: row?.fxSource, fxObservedAt: row?.fxObservedAt ?? null, closesAt: current?.closesAt ?? null,
        baselineKrw: current?.baselineKrw ?? null, basisFxSource: current?.basisFxSource ?? null,
      }
      const unavailable = { ...unavailableQuote('unavailable'), currency: 'KRW', domesticMarket: market }
      if (!row || row.state === 'retained' || deadline <= now) {
        if (!unified || poll || !row) { updated[id] = unavailable; continue }
        const { source, sourceUrl } = domesticPriceAttribution(sourceInstrument.startsWith('hyperliquid:'), row.fxSource)
        updated[id] = {
          ...unavailable, status: 'delayed', delayed: true, value: row.value, asOf: row.asOf, source, sourceUrl,
          domesticMarket: { ...market, lastDisplayOnly: true, baselineKrw: null, closesAt: null, basisFxSource: null },
        }
        continue
      }
      const hyperliquid = sourceInstrument.startsWith('hyperliquid:')
      const { formula, source, sourceUrl, timeLabel } = domesticPriceAttribution(hyperliquid, row.fxSource)
      const notes = [formula, `${timeLabel}: ${marketTimeKst(row.fxObservedAt)}`]
      if (row.baselineKrw && row.closesAt) {
        notes.push(`마감 기준: ${marketTimeKst(row.closesAt)} · ${liveNumber(row.baselineKrw, 0)}원`)
        if (row.basisFxSource === 'manual') notes.push('마감 기준가에는 수동 지정 환율을 적용했습니다.')
      }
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

  function receive(data: string, snapshot: boolean) {
    receivePacket(JSON.parse(data), snapshot)
  }

  function receivePacket(json: unknown, snapshot: boolean) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('Invalid domestic stream packet')
    const packet = json as Record<string, unknown>
    const now = Date.now()
    const nextRows = readRows(packet.items, now, expected, snapshot || !unified, unified)
    if (unified) holdComparison(nextRows, rows, now)
    const changed = new Set(nextRows.keys())
    let nextBars = snapshot ? {} : bars
    let nextDays = snapshot ? {} : dailyBars
    const max = snapshot ? domesticMinutePageSize : 2

    if (!unified) {
      const incoming = parseDomesticStockBars(packet.bars, now, max, packet.approximate)
      if (!incoming) throw new Error('Invalid domestic bars')
      nextBars = snapshot ? incoming : Object.fromEntries(Object.entries(incoming).map(([source, update]) => [
        source, mergeBars(bars[source] ?? [], update, domesticMinutePageSize),
      ]))
      if ('dailyBars' in packet) {
        const days = parseDomesticStockBars(packet.dailyBars, now, 2)
        if (!days || !dailyValid(days, now)) throw new Error('Invalid domestic daily bars')
        nextDays = Object.fromEntries(Object.entries(days).map(([source, update]) => {
          const previous = dailyBars[source]
          return [source, previous?.length === update.length && previous.every((bar, index) => update[index] !== undefined && sameBar(bar, update[index]))
            ? previous : update]
        }))
      }
    } else if (detailSource && instrument) {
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
    bars = nextBars
    dailyBars = nextDays
    hasSnapshot = true
    setFallback(false)
    publish(unified ? changed : undefined)
  }

  function attachView() {
    if (detachView) return
    const view = instrument ? `domestic-krw:${instrument}` : 'domestic-krw'
    let ready = false
    detachView = subscribeTabView(view, {
      frame(snapshot, data) {
        if (!snapshot && (!ready || viewRefused)) return
        if (viewRefused) {
          // The view is served again: the tab stream replaces the dedicated connection.
          viewRefused = false
          clearTimeout(retry)
          const current = connection
          connection = undefined
          current?.abort()
        }
        try {
          receivePacket(data, snapshot)
          ready = true
          failures = 0
        } catch {
          // Resubscribe for a fresh snapshot of this view.
          ready = false
          detachView?.()
          detachView = undefined
          clearTimeout(retry)
          if (listeners.size) retry = setTimeout(connect, Math.min(30_000, 3000 * 2 ** Math.min(failures++, 4)))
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
        if (!viewRefused && Date.now() >= nextStreamAttemptAt && !hasSnapshot) setFallback(true)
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
    if (unified && !viewRefused && await tabStreamSupported()) {
      if (listeners.size && !document.hidden && !viewRefused) attachView()
      return
    }
    if (!listeners.size || document.hidden || connection) return
    const remaining = nextStreamAttemptAt - Date.now()
    if (remaining > 0) {
      clearTimeout(retry)
      retry = setTimeout(connect, Math.min(remaining, 2_147_483_647))
      return
    }
    const controller = new AbortController()
    connection = controller
    let ready = false
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const armWatchdog = (duration: number) => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => controller.abort(), duration)
    }
    armWatchdog(unified ? 4_500 : 26_000)
    try {
      const response = import.meta.env.DEV
        ? await fetchMarketView((unified ? domesticKrwStreamPath : domesticStockStreamPath) + suffix, controller.signal, 'text/event-stream')
        : await fetch(new URL((unified ? publicDomesticKrwStreamPath : '/api/v1/market-display/hyperliquid-krw/stream') + suffix, apiOrigin ?? undefined), {
          headers: { Accept: 'text/event-stream' }, credentials: 'omit', cache: 'no-store',
          referrerPolicy: 'no-referrer', redirect: 'error', signal: controller.signal,
        })
      if (response.status === 429) {
        nextStreamAttemptAt = Math.max(nextStreamAttemptAt, Date.now() + (retryAfterMs(response.headers.get('Retry-After')) ?? 60_000))
        await response.body?.cancel()
        return
      }
      if (!response.ok || !response.body || !/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel()
        throw new Error('Domestic stream unavailable')
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8', { fatal: true })
      let pending = ''
      try {
        while (connection === controller && !controller.signal.aborted) {
          const result = await reader.read()
          if (result.done || controller.signal.aborted || connection !== controller) break
          pending += decoder.decode(result.value, { stream: true })
          let boundary: RegExpExecArray | null
          while ((boundary = /\r?\n\r?\n/.exec(pending))) {
            if (boundary.index > maxFrameSize) throw new Error('Oversized domestic stream frame')
            const fields = pending.slice(0, boundary.index).split(/\r?\n/)
            pending = pending.slice(boundary.index + boundary[0].length)
            const event = fields.find(line => line.startsWith('event:'))?.slice(6).trim()
            if (event === 'heartbeat') { if (ready) armWatchdog(26_000); continue }
            if (event !== 'snapshot' && event !== 'quotes') continue
            if (!ready && event !== 'snapshot') throw new Error('Domestic snapshot required')
            const body = fields.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
            receive(body, event === 'snapshot')
            ready = true
            failures = 0
            armWatchdog(26_000)
          }
          if (pending.length > maxFrameSize) throw new Error('Oversized domestic stream frame')
        }
      } finally {
        void reader.cancel().catch(() => {})
        reader.releaseLock()
      }
    } catch { /* Keep valid snapshots during reconnect. */ }
    finally {
      clearTimeout(watchdog)
      if (connection === controller) {
        connection = undefined
        publish()
        if (unified && Date.now() >= nextStreamAttemptAt && !hasSnapshot) setFallback(true)
        if (listeners.size && !document.hidden) retry = setTimeout(connect, Math.min(30_000, 3000 * 2 ** Math.min(failures++, 4)))
      }
    }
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

export const subscribeDomesticStockStream = createFeed(false)
/** Polls the in-memory JSON list; only while the API advertises `domesticSnapshot`. */
export const subscribeDomesticKrwSnapshot = createFeed(true, undefined, undefined, true)
const unifiedFeeds = new Map<string, ReturnType<typeof createFeed>>()
export function subscribeDomesticKrwStream(notify: Listener, fallback: NonNullable<Subscriber['fallback']>, instrument?: string) {
  const key = instrument ?? ''
  let subscribe = unifiedFeeds.get(key)
  if (!subscribe) {
    subscribe = createFeed(true, instrument, () => unifiedFeeds.delete(key))
    unifiedFeeds.set(key, subscribe)
  }
  return subscribe(notify, fallback)
}
