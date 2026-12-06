import { marketOrigin, marketResponse, marketRetryDelay, MarketRateLimitError } from './http'
import { marketGet, marketBinding, referenceQuote, unavailableQuote, type LiveQuote, type ReferenceResponse } from './api'
import { resetTabStream, setTabQuotes, tabStreamSupported, type QuoteSink } from './tab-stream'

type Packet = { full?: boolean; sentAt?: string; items: (ReferenceResponse & { key: string })[] }

async function readQuoteEvents(response: Response, receive: (type: string, data: string) => void) {
  if (!response.ok || !response.body || !/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    throw new Error('INVALID_QUOTE_STREAM')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = ''
  const maxFrame = 256 * 1024
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      pending += decoder.decode(value, { stream: true })
      let boundary: RegExpExecArray | null
      while ((boundary = /\r?\n\r?\n/.exec(pending))) {
        if (boundary.index > maxFrame) throw new Error('OVERSIZED_QUOTE_EVENT')
        const fields = pending.slice(0, boundary.index).split(/\r?\n/)
        pending = pending.slice(boundary.index + boundary[0].length)
        const type = fields.find(line => line.startsWith('event:'))?.slice(6).trim()
        if (type === 'quotes' || type === 'heartbeat') {
          receive(type, fields.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n'))
        }
      }
      if (pending.length > maxFrame) throw new Error('OVERSIZED_QUOTE_EVENT')
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
type Binding = NonNullable<ReturnType<typeof marketBinding>>
/** A list provider's viewport demand. `wanted` takes a binding id (`x` or `x|KRW`). */
export type QuoteDemand = { wanted: (id: string) => boolean; onChange: () => void }
type Subscriber = { bindings: Map<string, { id: string; binding: Binding }>; update: (quotes: Record<string, LiveQuote>) => void; demand?: QuoteDemand }
// Joins arriving within this window share one reconnect. The first subscription starts at once.
const regroupDelayMs = 200

/**
 * One public display stream per tab. Every provider's keys share a single connection; each provider
 * receives only its own keys. Reconnect starts with a full snapshot, never replays financial events.
 */
const subscribers = new Set<Subscriber>()
// Last decoded quote per key, handed to a provider that joins keys the tab already receives.
const latest = new Map<string, LiveQuote>()
let connected = new Map<string, Binding>()
let source: AbortController | undefined
let readingGeneration: number | undefined
let controller = new AbortController()
let retry: ReturnType<typeof setTimeout> | undefined
let poll: ReturnType<typeof setTimeout> | undefined
let regroup: ReturnType<typeof setTimeout> | undefined
let teardown = false
let watchdog: ReturnType<typeof setInterval> | undefined
let active = false
// The keys ride the tab-wide stream instead of a dedicated connection.
let tab = false
// Viewport demand narrows the keys only on the tab stream, where a change is a small POST. The
// dedicated stream would reconnect for every change, so it keeps every key. Unknown counts as yes.
let tabCapable: boolean | undefined
let epoch = 0
let revision = 0
let failures = 0
let live = false
let legacy = false
let lastEvent = Date.now()
let path = ''
let streamPath = ''

function dispatch(quotes: Map<string, LiveQuote>) {
  for (const [key, quote] of quotes) latest.set(key, quote)
  for (const subscriber of subscribers) {
    const update: Record<string, LiveQuote> = {}
    for (const [key, { id }] of subscriber.bindings) {
      const quote = quotes.get(key)
      if (quote) update[id] = quote
    }
    if (Object.keys(update).length) subscriber.update(update)
  }
}
const clear = (status: string) => dispatch(new Map([...connected.keys()].map(key => [key, unavailableQuote(status)])))
function decode(packet: Packet, full: boolean, streamPublishedAt?: number, keys = connected) {
  if (!Array.isArray(packet.items)) throw new Error('INVALID_QUOTE_PACKET')
  const result = new Map<string, LiveQuote>()
  for (const item of packet.items) {
    const binding = keys.get(item.key)
    if (!binding || result.has(item.key) || item.currency !== binding.currency || !Array.isArray(item.reasons)
      || typeof item.status !== 'string' || (item.value !== null && typeof item.value !== 'string')) throw new Error('INVALID_QUOTE_PACKET')
    const quote = referenceQuote(binding, item)
    result.set(item.key, streamPublishedAt === undefined ? quote : { ...quote, streamPublishedAt })
  }
  if (full && result.size !== keys.size) throw new Error('INCOMPLETE_QUOTE_PACKET')
  return result
}
async function snapshot(generation: number) {
  if (!active || generation !== epoch || document.hidden || readingGeneration === generation) return
  clearTimeout(poll)
  poll = undefined
  const delay = marketRetryDelay(path)
  if (delay > 0) {
    poll = setTimeout(() => { void snapshot(generation) }, delay)
    return
  }
  readingGeneration = generation
  const version = revision
  const signal = controller.signal
  // Viewport demand can change the keys while this read is in flight. The reply is checked against
  // the keys it was requested for, and only keys still wanted are delivered.
  let keys = connected
  try {
    let quotes: Map<string, LiveQuote>
    try { quotes = decode(await marketGet<Packet>(path, signal), true, undefined, keys) }
    catch (error) {
      // Rolling deploy: old API has no batch endpoint. Do not mask other batch failures.
      if (!(error instanceof Error) || error.message !== 'API_404') throw error
      legacy = true; disconnect(); clearTimeout(retry)
      // The per-key fallback does not follow the viewport: read every key the screens hold.
      const all = wanted()
      if (all.size && !sameKeys(all, connected)) applyKeys(all)
      keys = connected
      const pairs = await Promise.all([...keys].map(async ([key, binding]) => [key, referenceQuote(binding, await marketGet<ReferenceResponse>(`/instruments/${encodeURIComponent(binding.instrumentId)}/reference-price?currency=${binding.currency}`, signal))] as const))
      quotes = new Map(pairs)
    }
    if (active && generation === epoch && version === revision && !document.hidden) {
      dispatch(new Map([...quotes].filter(([key]) => connected.has(key))))
    }
  } catch (error) {
    if (!(error instanceof MarketRateLimitError) && active && generation === epoch && version === revision && !live) clear('error')
  } finally {
    if (readingGeneration === generation) readingGeneration = undefined
    if (active && generation === epoch && !live && !document.hidden) {
      // Keys added during the read are read now rather than at the next poll.
      const missed = [...connected.keys()].some(key => !keys.has(key))
      clearTimeout(poll); poll = setTimeout(() => { void snapshot(generation) }, missed ? 0 : Math.max(15_000, marketRetryDelay(path)))
    }
  }
}
function disconnect() { source?.abort(); source = undefined; live = false }
const tabSink: QuoteSink = {
  rows(rows, sentAt) {
    if (!active || !tab) return
    const items = rows.filter(row => connected.has(row.key)) as unknown as Packet['items']
    if (!items.length) return
    try {
      dispatch(decode({ items }, false, sentAt)); live = true; failures = 0; revision++
      clearTimeout(poll); poll = undefined
    } catch {
      revision++
      clear('error')
      resetTabStream()
    }
  },
  down() {
    if (!active || !tab) return
    live = false
    if (poll === undefined) void snapshot(epoch)
  },
  disabled() {
    if (!tab) return
    tab = false; live = false; tabCapable = false
    if (active) { applyKeys(wanted()); void connect(epoch) }
  },
}
async function connect(generation: number) {
  if (!active || document.hidden || generation !== epoch || !marketOrigin || legacy) return
  const supported = await tabStreamSupported()
  const narrowed = tabCapable !== false
  tabCapable = supported
  if (supported) {
    if (!active || document.hidden || generation !== epoch || legacy) return
    tab = true
    const keys = wanted()
    if (!keys.size) { stop(); return }
    if (!sameKeys(keys, connected)) applyKeys(keys)
    setTabQuotes(tabSink, connected.keys())
    return
  }
  if (!active || document.hidden || generation !== epoch) return
  // Keys hidden by viewport demand return for the dedicated stream.
  if (narrowed) applyKeys(wanted())
  const delay = marketRetryDelay(streamPath)
  if (delay > 0) {
    retry = setTimeout(() => { void connect(generation) }, delay)
    return
  }
  disconnect()
  const connection = new AbortController()
  source = connection
  let initialized = false
  lastEvent = Date.now()
  try {
    const response = await marketResponse(streamPath, {
      headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: connection.signal,
    })
    await readQuoteEvents(response, (type, data) => {
      if (source !== connection || !active || generation !== epoch) return
      lastEvent = Date.now()
      if (type === 'heartbeat') return
      try {
        const packet = JSON.parse(data) as Packet
        if (!initialized && packet.full !== true) throw new Error('INITIAL_SNAPSHOT_REQUIRED')
        const published = typeof packet.sentAt === 'string' ? Date.parse(packet.sentAt) : NaN
        const quotes = decode(packet, packet.full === true, Number.isFinite(published) ? published : undefined)
        dispatch(quotes); initialized = true; live = true; failures = 0; revision++
        clearTimeout(poll); poll = undefined
      } catch (error) {
        revision++
        clear('error')
        throw error
      }
    })
  } catch {
    // Keep the last valid quote while REST or the stream recovers.
  } finally {
    if (source === connection && generation === epoch && active) {
      disconnect()
      if (poll === undefined) void snapshot(generation)
      const backoff = Math.min(30_000, 3000 * 2 ** Math.min(failures++, 3)) + Math.random() * 500
      retry = setTimeout(() => { void connect(generation) }, Math.max(backoff, marketRetryDelay(streamPath)))
    }
  }
}
function resume(streamOnly = false) {
  // A live stream replaced for new keys sends a full snapshot. REST runs only if that stream fails.
  const reconnectLive = streamOnly === true && live
  epoch++; controller.abort(); controller = new AbortController(); clearTimeout(retry); clearTimeout(poll); poll = undefined; disconnect()
  if (document.hidden || !active) return
  if (!reconnectLive) void snapshot(epoch)
  void connect(epoch)
}
const onVisibility = () => resume()
function wanted() {
  const keys = new Map<string, Binding>()
  const narrow = tabCapable !== false && !legacy
  for (const subscriber of subscribers) {
    for (const [key, { id, binding }] of subscriber.bindings) {
      if (narrow && subscriber.demand && !subscriber.demand.wanted(id)) continue
      keys.set(key, binding)
    }
  }
  return keys
}
function applyKeys(keys: Map<string, Binding>) {
  // Quotes of keys that left the tab would no longer refresh. Never hand them to a later provider.
  for (const key of latest.keys()) if (!keys.has(key)) latest.delete(key)
  connected = keys
  const query = new URLSearchParams()
  connected.forEach((_, key) => query.append('item', key))
  path = `/instruments/reference-prices?${query}`
  streamPath = `/instruments/reference-prices/stream?${query}`
}
function sameKeys(a: Map<string, Binding>, b: Map<string, Binding>) {
  return a.size === b.size && [...a.keys()].every(key => b.has(key))
}
function start() {
  regroup = undefined
  scheduled++
  const keys = wanted()
  if (!subscribers.size || !keys.size) return stop()
  if (active && sameKeys(keys, connected)) return
  applyKeys(keys)
  const regrouping = active
  // The tab-wide stream changes its keys in place: no reconnect, no REST snapshot.
  // While the tab stream is down, the REST poll picks up the new keys on its next read (15 s).
  if (regrouping && tab) { setTabQuotes(tabSink, connected.keys()); return }
  if (!active) {
    active = true
    watchdog = setInterval(() => {
      if (source && !document.hidden && Date.now() - lastEvent > 25000) resume()
    }, 5000)
    document.addEventListener('visibilitychange', onVisibility)
  }
  resume(regrouping)
}
function stop() {
  if (!active) return
  active = false; epoch++; disconnect(); controller.abort(); controller = new AbortController()
  if (tab) { tab = false; setTabQuotes(undefined) }
  clearTimeout(retry); clearTimeout(poll); poll = undefined; clearInterval(watchdog)
  document.removeEventListener('visibilitychange', onVisibility)
  connected = new Map(); latest.clear(); failures = 0; legacy = false
}
let scheduled = 0
function schedule(immediate: boolean) {
  clearTimeout(regroup)
  regroup = undefined
  const token = ++scheduled
  // A synchronous unmount (including Strict Mode) shouldn't open a disposable stream. Screens mount
  // their providers in one commit, so the first start and the teardown wait only for a microtask.
  if (immediate) queueMicrotask(() => { if (token === scheduled) start() })
  else regroup = setTimeout(start, regroupDelayMs)
}

export function subscribeMarketQuotes(ids: string[], update: (quotes: Record<string, LiveQuote>) => void, includeKrw = false, demand?: QuoteDemand) {
  const bindings = new Map<string, { id: string; binding: Binding }>(ids.flatMap(id => {
    const binding = marketBinding(id)
    if (!binding) return []
    const entries = [[`${binding.instrumentId}|${binding.currency}`, { id, binding }] as const]
    if (includeKrw && binding.currency === 'USD') entries.push([`${binding.instrumentId}|KRW`, { id: `${id}|KRW`, binding: { ...binding, currency: 'KRW' } }])
    return entries
  }))
  const subscriber: Subscriber = { bindings, update, demand }
  // Scrolling regroups like a screen change: one POST on the tab stream after the regroup delay.
  if (demand) demand.onChange = () => { if (subscribers.has(subscriber)) schedule(!active) }
  // A provider of the next screen can join before the previous screen's teardown runs.
  const replacing = teardown
  teardown = false
  subscribers.add(subscriber)
  if (active && [...bindings.keys()].every(key => connected.has(key))) {
    // The tab already receives these keys. Hand over the last decoded values without reconnecting.
    queueMicrotask(() => {
      if (!subscribers.has(subscriber)) return
      const known = Object.fromEntries([...bindings].flatMap(([key, { id }]) => {
        const quote = latest.get(key)
        return quote ? [[id, quote]] : []
      }))
      if (Object.keys(known).length) update(known)
    })
    // Drop keys only the previous screen needed.
    if (replacing) schedule(false)
  } else schedule(!active)
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    if (demand) demand.onChange = () => {}
    subscribers.delete(subscriber)
    if (subscribers.size) { schedule(false); return }
    clearTimeout(regroup); regroup = undefined
    const token = ++scheduled
    teardown = true
    queueMicrotask(() => { if (token === scheduled && teardown) { teardown = false; stop() } })
  }
}
