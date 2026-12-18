import type { Page } from '@playwright/test'

/**
 * Replaces every quote transport with an in-page model and meters what the page receives.
 * The model follows the production row shapes: a reference row is about 870 bytes and an update
 * changes its price, time and change fields. Legacy streams resend whole changed rows; the
 * unified stream (a websocket) sends a field patch after the first row. Bytes are uncompressed SSE
 * payloads and websocket JSON text frames.
 */
export type StreamMeterOptions = { unified: boolean; tickMs?: number }
export type StreamMeterReport = {
  openStreams: number; streamsOpened: number; byKind: Record<string, number>
  streamBytes: number; streamEvents: number; restQuoteRequests: number; restQuoteBytes: number
  subscriptionPosts: number; subscriptionBytes: number; durationMs: number
  latency: { p50: number | null; p95: number | null; samples: number }
}

export async function installStreamMeter(page: Page, options: StreamMeterOptions) {
  await page.addInitScript(({ unified, tickMs }) => {
    type Row = Record<string, unknown>
    type Conn = {
      kind: 'quotes' | 'domestic' | 'unified'; controller?: ReadableStreamDefaultController<Uint8Array>
      items: Set<string>; views: Set<string>; delivered: Map<string, string>; viewVersions: Map<string, number>
      bytes: number; events: number; closed: boolean; socket?: FakeSocket; seq: number
    }
    const encoder = new TextEncoder()
    const connections: Conn[] = []
    const meter = { since: performance.now(), bytes: 0, events: 0, opened: 0, rest: 0, restBytes: 0, posts: 0, postBytes: 0, latencies: [] as number[] }
    let tick = 0
    const iso = (ms: number) => new Date(ms).toISOString()
    const domesticSources: [string, string][] = [
      ['binance:SAMSUNGUSDT', 'hyperliquid:xyz:SMSN'], ['binance:SKHYNIXUSDT', 'hyperliquid:xyz:SKHX'],
      ['binance:HYUNDAIUSDT', 'hyperliquid:xyz:HYUNDAI'], ['binance:NAVERUSDT', 'binance:NAVERUSDT'],
      ['binance:LGELECTRONICSUSDT', 'binance:LGELECTRONICSUSDT'], ['binance:HANMIUSDT', 'binance:HANMIUSDT'],
      ['binance:SAMSUNGEMUSDT', 'binance:SAMSUNGEMUSDT'],
    ]
    // Deterministic: each key changes about every third tick, offset by its own hash.
    const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    const version = (key: string, at = tick) => Math.floor((at + (hash(key) % 3)) / 3)
    function referenceRow(key: string): Row {
      const [instrument, currency] = key.split('|')
      const v = version(key), now = Date.now()
      const base = currency === 'KRW' ? 198_000 : 83
      const value = (base * (1 + ((v % 17) - 8) / 1000)).toFixed(currency === 'KRW' ? 1 : 9)
      const baseline = (base * 0.998).toFixed(9)
      const at = iso(now - 400 - (hash(key) % 300))
      const domestic = /SAMSUNG|SKHYNIX|HYUNDAI|NAVER|LGELECTRONICS|HANMI/.test(instrument ?? '')
      return {
        key, value, currency, status: 'single_market', reasons: [], asOf: at,
        change: {
          absolute: (Number(value) - Number(baseline)).toFixed(7), percent: ((Number(value) / Number(baseline) - 1) * 100).toFixed(18),
          baselineValue: baseline, baselineObservedAt: '2026-12-05T23:59:56.101048Z', baselineSourceAt: '2026-12-05T23:59:55.894Z',
          baselineEvidenceId: '51063433', currentAsOf: at, comparison: domestic ? 'after_market_close_estimate' : 'utc_day_estimate',
          sessionDate: '2026-12-06', closesAt: '2026-12-06T00:00:00Z',
        },
        changeBasis: {
          kind: domestic ? 'after_market_close_estimate' : 'utc_day_estimate', market: domestic ? 'KR' : 'UTC',
          timeZone: domestic ? 'Asia/Seoul' : 'UTC', rollover: domestic ? 'after_market_close' : 'local_midnight',
          calendarThrough: '9999-12-31', sessionDate: '2026-12-06', closesAt: '2026-12-06T00:00:00Z', reason: null,
          captureMethod: 'observed_book_midpoint', recoveredAt: null,
        },
        change24h: null, sourceChange24h: null, display: null,
      }
    }
    function domesticRow(instrumentId: string, sourceInstrument: string): Row {
      const v = version(instrumentId), now = Date.now()
      return {
        instrumentId, sourceInstrument, state: 'available', value: String(61_000 + (v % 13) * 50),
        asOf: iso(now - 300), expiresAt: iso(now + 29_000), fxObservedAt: iso(now - 1000),
        closesAt: iso(now - 86_400_000), baselineKrw: '61000', absolute: String((v % 13) * 50), percent: ((v % 13) * 0.08).toFixed(2),
        basisFxSource: 'provider',
      }
    }
    function bars(source: string, count: number) {
      const minute = Math.floor(Date.now() / 60_000) * 60
      const close = 61_000 + (version(source) % 13) * 50
      return { [source]: Array.from({ length: count }, (_, i) => [minute - (count - 1 - i) * 60, close, close + 20, close - 20, close]) }
    }
    function domesticPayload(view: string, full: boolean, changedOnly: boolean) {
      const detail = view.startsWith('domestic-krw:') ? view.slice('domestic-krw:'.length) : null
      const rows = domesticSources.filter(([id]) => !detail || id === detail)
        .filter(([id]) => !changedOnly || version(id) !== version(id, tick - 1))
        .map(([id, source]) => domesticRow(id, source))
      if (!detail) return { items: rows }
      const source = domesticSources.find(([id]) => id === detail)?.[1] ?? detail
      const day = Math.floor(Date.now() / 86_400_000) * 86_400
      const close = 61_000 + (version(detail) % 13) * 50
      const payload: Record<string, unknown> = { items: rows, bars: bars(source, full ? 120 : 2), approximate: { [source]: [] } }
      if (full) payload.dailyBars = { [source]: [[day - 86_400, 60_000, 62_000, 59_000, 61_000], [day, 61_000, close + 20, 60_900, close]] }
      return payload
    }
    function write(conn: Conn, event: string, data: unknown) {
      if (conn.closed) return
      const socket = conn.socket
      const text = socket
        ? JSON.stringify({ v: 1, type: event, seq: ++conn.seq, data })
        : `event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`
      const frame = encoder.encode(text)
      conn.bytes += frame.length
      conn.events++
      meter.bytes += frame.length
      meter.events++
      if (socket) {
        queueMicrotask(() => { if (socket.readyState === 1) socket.onmessage?.(new MessageEvent('message', { data: text })) })
        return
      }
      try { conn.controller?.enqueue(frame) } catch { conn.closed = true }
    }
    function patch(before: Row, after: Row) {
      const result: Row = {}
      for (const [field, value] of Object.entries(after)) {
        const old = before[field]
        if (value && old && typeof value === 'object' && typeof old === 'object' && !Array.isArray(value) && !Array.isArray(old)) {
          const nested = patch(old as Row, value as Row)
          if (Object.keys(nested).length) result[field] = nested
        } else if (JSON.stringify(old) !== JSON.stringify(value)) result[field] = value
      }
      return result
    }
    function sendQuotes(conn: Conn, keys: Iterable<string>, full: boolean) {
      const items: Row[] = []
      for (const key of keys) {
        const row = referenceRow(key)
        const json = JSON.stringify(row)
        const previous = conn.delivered.get(key)
        if (previous === json) continue
        if (conn.kind === 'unified') items.push(previous ? { key, patch: patch(JSON.parse(previous) as Row, row) } : { key, row })
        else items.push(row)
        conn.delivered.set(key, json)
      }
      if (!items.length) return
      write(conn, 'quotes', conn.kind === 'unified'
        ? { v: 1, sentAt: iso(Date.now()), items }
        : { items, full, sentAt: iso(Date.now()) })
    }
    function sendViews(conn: Conn, views: Iterable<string>) {
      for (const view of views) {
        const delivered = conn.viewVersions.get(view)
        const snapshot = delivered === undefined
        const payload = domesticPayload(view, snapshot, !snapshot)
        if (!snapshot && !(payload.items as Row[]).length) continue
        conn.viewVersions.set(view, tick)
        if (conn.kind === 'unified') write(conn, 'domestic', { v: 1, view, snapshot, data: payload })
        else write(conn, snapshot ? 'snapshot' : 'quotes', payload)
      }
    }
    function open(kind: Conn['kind'], items: string[], views: string[], signal?: AbortSignal | null) {
      let conn!: Conn
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          conn = { kind, controller, items: new Set(items), views: new Set(views), delivered: new Map(), viewVersions: new Map(), bytes: 0, events: 0, closed: false, seq: 0 }
          connections.push(conn)
          meter.opened++
        },
        cancel() { conn.closed = true },
      })
      signal?.addEventListener('abort', () => { if (!conn.closed) { conn.closed = true; try { conn.controller.error(new DOMException('Aborted', 'AbortError')) } catch { /* closed */ } } })
      queueMicrotask(() => {
        if (kind !== 'domestic') sendQuotes(conn, conn.items, true)
        sendViews(conn, conn.views)
      })
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
    }
    // The tab-wide stream: a websocket that starts empty and changes keys by message.
    const Native = window.WebSocket
    class FakeSocket {
      readyState = 0
      binaryType = 'blob'
      onopen: ((event: Event) => void) | null = null
      onmessage: ((event: MessageEvent) => void) | null = null
      onclose: ((event: CloseEvent) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      private conn!: Conn
      constructor(url: string) {
        if (!unified || !new URL(url).pathname.endsWith('/api/v1/ws')) return new Native(url) as unknown as FakeSocket
        this.conn = { kind: 'unified', items: new Set(), views: new Set(), delivered: new Map(), viewVersions: new Map(), bytes: 0, events: 0, closed: false, socket: this, seq: 0 }
        connections.push(this.conn)
        meter.opened++
        queueMicrotask(() => {
          this.readyState = 1
          this.onopen?.(new Event('open'))
          write(this.conn, 'hello', { v: 1, id: crypto.randomUUID().replace(/-/g, '').slice(0, 22) })
          write(this.conn, 'status', { v: 1, maintenance: false, version: 0 })
        })
      }
      send(text: string) {
        const conn = this.conn
        if (conn.closed) return
        meter.posts++
        meter.postBytes += encoder.encode(text).length
        const message = JSON.parse(text) as { type: string; id: string; items?: string[]; views?: string[] }
        const add = message.type === 'subscribe'
        if (add) {
          message.items?.forEach(key => conn.items.add(key))
          message.views?.forEach(view => conn.views.add(view))
        } else {
          message.items?.forEach(key => conn.items.delete(key))
          message.views?.forEach(view => { conn.views.delete(view); conn.viewVersions.delete(view) })
        }
        const reply = JSON.stringify({ v: 1, type: 'ack', re: message.id, items: conn.items.size, views: conn.views.size })
        queueMicrotask(() => {
          if (this.readyState === 1) this.onmessage?.(new MessageEvent('message', { data: reply }))
          if (add) { sendQuotes(conn, message.items ?? [], false); sendViews(conn, message.views ?? []) }
        })
      }
      close() {
        if (this.readyState >= 2) return
        this.conn.closed = true
        this.readyState = 3
        queueMicrotask(() => this.onclose?.(new CloseEvent('close', { code: 1000 })))
      }
    }
    if (unified) Object.assign(window, { WebSocket: FakeSocket })
    setInterval(() => {
      tick++
      for (const conn of connections) {
        if (conn.closed) continue
        if (conn.kind !== 'domestic') sendQuotes(conn, conn.items, false)
        sendViews(conn, conn.views)
      }
    }, tickMs)
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const request = input instanceof Request ? input : null
      const url = new URL(request ? request.url : String(input), location.href)
      const signal = init?.signal ?? request?.signal
      const path = url.pathname
      if (path.endsWith('/instruments/reference-prices/stream')) return open('quotes', url.searchParams.getAll('item'), [], signal)
      if (path.endsWith('/instruments/reference-prices')) {
        const body = JSON.stringify({ items: url.searchParams.getAll('item').map(referenceRow) })
        meter.rest++
        meter.restBytes += encoder.encode(body).length
        return new Response(body, { headers: { 'Content-Type': 'application/json' } })
      }
      if (path === '/market-view/domestic-krw-stream') {
        const instrument = url.searchParams.get('instrument')
        return open('domestic', [], [instrument ? `domestic-krw:${instrument}` : 'domestic-krw'], signal)
      }
      if (path === '/api/v1/site-status') {
        return json({ maintenance: false, version: 0, updatedAt: null, capabilities: { arenaEntryExits: 1, ...(unified && { unifiedStream: 1, streamSocket: 1 }) } })
      }
      return original(input, init)
    }
    Object.assign(window, {
      streamMeter: {
        reset() { Object.assign(meter, { since: performance.now(), bytes: 0, events: 0, opened: 0, rest: 0, restBytes: 0, posts: 0, postBytes: 0 }); meter.latencies.length = 0 },
        report() {
          const live = connections.filter(conn => !conn.closed)
          const byKind: Record<string, number> = {}
          for (const conn of live) byKind[conn.kind] = (byKind[conn.kind] ?? 0) + 1
          return {
            openStreams: live.length, streamsOpened: meter.opened, byKind, streamBytes: meter.bytes, streamEvents: meter.events,
            restQuoteRequests: meter.rest, restQuoteBytes: meter.restBytes, subscriptionPosts: meter.posts, subscriptionBytes: meter.postBytes,
            durationMs: Math.round(performance.now() - meter.since), latency: { p50: null, p95: null, samples: 0 },
          }
        },
      },
    })
  }, { unified: options.unified, tickMs: options.tickMs ?? 667 })
}

export function readStreamMeter(page: Page) {
  return page.evaluate(() => (window as unknown as { streamMeter: { report(): StreamMeterReport } }).streamMeter.report())
}
export function resetStreamMeter(page: Page) {
  return page.evaluate(() => (window as unknown as { streamMeter: { reset(): void } }).streamMeter.reset())
}
