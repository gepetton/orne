import { marketOrigin, marketResponse, marketRetryDelay, MarketRateLimitError } from './http'
import { marketGet, marketBinding, referenceQuote, unavailableQuote, type LiveQuote, type ReferenceResponse } from './api'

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
/** Public display channel only. Reconnect starts with a full snapshot, never replays financial events. */
export function subscribeMarketQuotes(ids: string[], update: (quotes: Record<string, LiveQuote>) => void, includeKrw = false) {
  const bindings = new Map<string, { id: string; binding: NonNullable<ReturnType<typeof marketBinding>> }>(ids.flatMap(id => {
    const binding = marketBinding(id)
    if (!binding) return []
    const entries = [[`${binding.instrumentId}|${binding.currency}`, { id, binding }] as const]
    if (includeKrw && binding.currency === 'USD') entries.push([`${binding.instrumentId}|KRW`, { id: `${id}|KRW`, binding: { ...binding, currency: 'KRW' } }])
    return entries
  }))
  const query = new URLSearchParams()
  bindings.forEach((_, key) => query.append('item', key))
  const path = `/instruments/reference-prices?${query}`
  const streamPath = `/instruments/reference-prices/stream?${query}`
  let source: AbortController | undefined
  let readingGeneration: number | undefined
  let controller = new AbortController()
  let retry: ReturnType<typeof setTimeout> | undefined
  let poll: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let epoch = 0
  let revision = 0
  let failures = 0
  let live = false
  let legacy = false
  let lastEvent = Date.now()
  const clear = (status: string) => update(Object.fromEntries([...bindings.values()].map(({ id }) => [id, unavailableQuote(status)])))
  const decode = (packet: Packet, full: boolean, streamPublishedAt?: number) => {
    if (!Array.isArray(packet.items)) throw new Error('INVALID_QUOTE_PACKET')
    const result: Record<string, LiveQuote> = {}
    const seen = new Set<string>()
    for (const item of packet.items) {
      const entry = bindings.get(item.key)
      if (!entry || seen.has(item.key) || item.currency !== entry.binding.currency || !Array.isArray(item.reasons)
        || typeof item.status !== 'string' || (item.value !== null && typeof item.value !== 'string')) throw new Error('INVALID_QUOTE_PACKET')
      seen.add(item.key)
      const quote = referenceQuote(entry.binding, item)
      result[entry.id] = streamPublishedAt === undefined ? quote : { ...quote, streamPublishedAt }
    }
    if (full && seen.size !== bindings.size) throw new Error('INCOMPLETE_QUOTE_PACKET')
    return result
  }
  async function snapshot(generation: number) {
    if (stopped || generation !== epoch || document.hidden || readingGeneration === generation) return
    clearTimeout(poll)
    poll = undefined
    const delay = marketRetryDelay(path)
    if (delay > 0) {
      poll = setTimeout(() => { void snapshot(generation) }, delay)
      return
    }
    readingGeneration = generation
    const version = revision
    try {
      let quotes: Record<string, LiveQuote>
      try { quotes = decode(await marketGet<Packet>(path, controller.signal), true) }
      catch (error) {
        // Rolling deploy: old API has no batch endpoint. Do not mask other batch failures.
        if (!(error instanceof Error) || error.message !== 'API_404') throw error
        legacy = true; disconnect(); clearTimeout(retry)
        const pairs = await Promise.all([...bindings.values()].map(async ({ id, binding }) => [id, referenceQuote(binding, await marketGet<ReferenceResponse>(`/instruments/${encodeURIComponent(binding.instrumentId)}/reference-price?currency=${binding.currency}`, controller.signal))] as const))
        quotes = Object.fromEntries(pairs)
      }
      if (!stopped && generation === epoch && version === revision && !document.hidden) update(quotes)
    } catch (error) {
      if (!(error instanceof MarketRateLimitError) && !stopped && generation === epoch && version === revision && !live) clear('error')
    } finally {
      if (readingGeneration === generation) readingGeneration = undefined
      if (!stopped && generation === epoch && !live && !document.hidden) {
        clearTimeout(poll); poll = setTimeout(() => { void snapshot(generation) }, Math.max(15_000, marketRetryDelay(path)))
      }
    }
  }
  function disconnect() { source?.abort(); source = undefined; live = false }
  async function connect(generation: number) {
    if (stopped || document.hidden || generation !== epoch || !marketOrigin || legacy) return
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
        if (source !== connection || stopped || generation !== epoch) return
        lastEvent = Date.now()
        if (type === 'heartbeat') return
        try {
          const packet = JSON.parse(data) as Packet
          if (!initialized && packet.full !== true) throw new Error('INITIAL_SNAPSHOT_REQUIRED')
          const published = typeof packet.sentAt === 'string' ? Date.parse(packet.sentAt) : NaN
          const quotes = decode(packet, packet.full === true, Number.isFinite(published) ? published : undefined)
          update(quotes); initialized = true; live = true; failures = 0; revision++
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
      if (source === connection && generation === epoch && !stopped) {
        disconnect()
        if (poll === undefined) void snapshot(generation)
        const backoff = Math.min(30_000, 3000 * 2 ** Math.min(failures++, 3)) + Math.random() * 500
        retry = setTimeout(() => { void connect(generation) }, Math.max(backoff, marketRetryDelay(streamPath)))
      }
    }
  }
  function resume() {
    epoch++; controller.abort(); controller = new AbortController(); clearTimeout(retry); clearTimeout(poll); poll = undefined; disconnect()
    if (document.hidden || stopped) return
    void snapshot(epoch); void connect(epoch)
  }
  const watchdog = setInterval(() => {
    if (source && !document.hidden && Date.now() - lastEvent > 25000) resume()
  }, 5000)
  document.addEventListener('visibilitychange', resume)
  // A synchronous unmount (including Strict Mode) shouldn't open a disposable stream.
  queueMicrotask(() => { if (!stopped && epoch === 0) resume() })
  return () => { stopped = true; epoch++; disconnect(); controller.abort(); clearTimeout(retry); clearTimeout(poll); clearInterval(watchdog); document.removeEventListener('visibilitychange', resume) }
}
