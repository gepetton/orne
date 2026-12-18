import type { Page, WebSocketRoute } from '@playwright/test'

const names = {
  SAMSUNG: '삼성전자', SKHYNIX: 'SK하이닉스', HYUNDAI: '현대차', NAVER: '네이버',
  LGELECTRONICS: 'LG전자', HANMI: '한미반도체', SAMSUNGEM: '삼성전기',
}
type StockKey = keyof typeof names

export type StockFixture = {
  value: string | null
  state?: 'available' | 'delayed'
  observedAt?: number
  expiresAt?: number
  comparison?: { baseline: string; absolute: string; percent: string; source: 'manual' | 'provider'; closesAt?: string }
}
const defaultStock: StockFixture = {
  value: '123.45',
  comparison: { baseline: '120', absolute: '3.45', percent: '2.88', source: 'provider' },
}

const snapshotSources: Partial<Record<StockKey, string>> = { SAMSUNG: 'SMSN', SKHYNIX: 'SKHX', HYUNDAI: 'HYUNDAI' }
export const domesticSnapshotPath = '/api/v1/market-display/domestic-krw/quotes'

/** The in-memory JSON list: the unified stream's domestic snapshot event of the seven stocks. */
export function domesticSnapshot(now: number, overrides: Partial<Record<StockKey, StockFixture>> = {}) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const items = (Object.keys(names) as StockKey[]).map(key => {
    const instrumentId = `binance:${key}USDT`
    const coin = snapshotSources[key]
    const identity = { instrumentId, sourceInstrument: coin ? `hyperliquid:xyz:${coin}` : instrumentId }
    const stock = overrides[key] ?? defaultStock
    if (stock.value === null) return { ...identity, state: 'unavailable' }
    const comparison = stock.comparison
    return {
      ...identity, state: stock.state ?? 'available', value: stock.value, asOf: iso(stock.observedAt ?? now - 200),
      expiresAt: iso(stock.expiresAt ?? now + 59_000), fxObservedAt: iso(now - 900_000),
      ...(comparison && {
        closesAt: comparison.closesAt ?? '2026-11-20T11:00:00+00:00', baselineKrw: comparison.baseline,
        absolute: comparison.absolute, percent: comparison.percent, basisFxSource: comparison.source,
      }),
    }
  })
  return { v: 1, view: 'domestic-krw', snapshot: true, data: { items } }
}

type SnapshotSample = (now: number) => Partial<Record<StockKey, StockFixture>> | number
const snapshotSamples = new WeakMap<Page, { sample: SnapshotSample; reads: number }>()

/**
 * Answers the JSON snapshot inside the page, ahead of any API route a spec installs. A number
 * from the sample is an HTTP status. A later call replaces the sample of the page.
 */
export async function mockDomesticStocks(page: Page, sample: SnapshotSample = () => ({})) {
  const known = snapshotSamples.get(page)
  if (known) { known.sample = sample; return known }
  const state = { sample, reads: 0 }
  snapshotSamples.set(page, state)
  await page.exposeFunction('orneDomesticSnapshot', (now: number) => {
    state.reads++
    const result = state.sample(now)
    return typeof result === 'number' ? result : JSON.stringify(domesticSnapshot(now, result))
  })
  await page.addInitScript(path => {
    const fetchOriginal = window.fetch
    window.fetch = async (input, init) => {
      if (new URL(input instanceof Request ? input.url : input, location.href).pathname !== path) return fetchOriginal(input, init)
      const read = (window as unknown as { orneDomesticSnapshot: (now: number) => Promise<string | number> }).orneDomesticSnapshot
      const body = await read(Date.now())
      return typeof body === 'number' ? new Response(null, { status: body })
        : new Response(body, { headers: { 'Content-Type': 'application/json' } })
    }
  }, domesticSnapshotPath)
  return state
}

const streamPath = '/market-view/domestic-stocks-stream'
const sources = { SAMSUNG: 'SMSN', SKHYNIX: 'SKHX', HYUNDAI: 'HYUNDAI' }
type StockSample = Partial<Record<StockKey, StockFixture>>
type MinuteBars = Record<string, number[][]>

function streamEvent(event: 'snapshot' | 'quotes', now: number, overrides: StockSample, bars: MinuteBars, approximate?: Record<string, number[]>, daily?: MinuteBars) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const items = (Object.keys(sources) as (keyof typeof sources)[]).map(key => {
    const stock = overrides[key] ?? defaultStock
    const identity = { instrumentId: `binance:${key}USDT`, sourceInstrument: `hyperliquid:xyz:${sources[key]}` }
    if (stock.value === null) return { ...identity, state: 'unavailable' }
    const comparison = stock.comparison
    return {
      ...identity, state: 'available', value: stock.value, asOf: iso(stock.observedAt ?? now - 200),
      expiresAt: iso(stock.expiresAt ?? now + 29_000), fxObservedAt: iso(now - 1000),
      ...(comparison && {
        closesAt: comparison.closesAt ?? iso(now - 86_400_000), baselineKrw: comparison.baseline,
        absolute: comparison.absolute, percent: comparison.percent, basisFxSource: comparison.source,
      }),
    }
  })
  const series = Object.fromEntries(Object.values(sources).map(coin => {
    const key = `hyperliquid:xyz:${coin}`
    return [key, bars[key] ?? []]
  }))
  const flags = approximate && Object.fromEntries(Object.keys(series).map(key => [key, approximate[key] ?? []]))
  const dailyBars = daily && Object.fromEntries(Object.keys(series).map(key => [key, daily[key] ?? []]))
  return `event: ${event}\ndata: ${JSON.stringify({ items, bars: series, approximate: flags, dailyBars })}\n\n`
}

// A build reads the same stream from the public API instead of the development proxy.
export const publicStreamPath = '/api/v1/market-display/hyperliquid-krw/stream'

export function mockDomesticStockStream(page: Page, sample: (now: number) => StockSample = () => ({}), bars: (now: number) => MinuteBars = () => ({})) {
  return page.route(url => url.pathname.endsWith(streamPath) || url.pathname === publicStreamPath, async route => {
    try {
      const now = await route.request().frame().evaluate(() => Date.now())
      await route.fulfill({
        contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' },
        body: streamEvent('snapshot', now, sample(now), bars(now)),
      })
    } catch (error) {
      if (!/Execution context was destroyed|Target page, context or browser has been closed/.test(String(error))) throw error
      await route.abort().catch(() => {})
    }
  })
}

export async function controlDomesticStockStream(page: Page) {
  await page.addInitScript(path => {
    const state = { controllers: [] as ReadableStreamDefaultController<Uint8Array>[] }
    Object.assign(window, { domesticTestStream: state })
    const fetchOriginal = window.fetch
    window.fetch = (input, init) => {
      if (new URL(input instanceof Request ? input.url : input, location.href).pathname !== path) return fetchOriginal(input, init)
      const body = new ReadableStream<Uint8Array>({ start: controller => { state.controllers.push(controller) } })
      return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }))
    }
  }, streamPath)
  type TestWindow = Window & { domesticTestStream: { controllers: ReadableStreamDefaultController<Uint8Array>[] } }
  return {
    connections: () => page.evaluate(() => (window as TestWindow).domesticTestStream.controllers.length),
    close: () => page.evaluate(() => {
      const controller = (window as TestWindow).domesticTestStream.controllers.at(-1)
      if (!controller) throw new Error('Missing stream controller')
      controller.close()
    }),
    send: async (event: 'snapshot' | 'quotes', sample: StockSample = {}, bars: MinuteBars = {}, approximate?: Record<string, number[]>, daily?: MinuteBars) => {
      const now = await page.evaluate(() => Date.now())
      await page.evaluate(frame => {
        const controller = (window as TestWindow).domesticTestStream.controllers.at(-1)
        if (!controller) throw new Error('Missing stream controller')
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode(frame.slice(0, 8)))
        controller.enqueue(encoder.encode(frame.slice(8)))
      }, streamEvent(event, now, sample, bars, approximate, daily))
    },
  }
}

/**
 * Drives the domestic views of the display websocket (the SSE stream was removed on 2026-12-18).
 * requests() lists the views of the page's open socket the way the old stream URLs read: '' for the
 * list, '?instrument=…' for a detail view.
 */
export async function controlDomesticKrwStream(page: Page) {
  const sockets: { ws: WebSocketRoute; views: Set<string>; seq: number }[] = []
  await page.route(url => url.pathname === '/api/v1/site-status', route => route.fulfill({ json: {
    value: null, status: 'unavailable', reasons: [], items: [], nextBefore: null, capabilities: { unifiedStream: 1, streamSocket: 1 },
  } }))
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    const socket = { ws, views: new Set<string>(), seq: 0 }
    sockets.push(socket)
    // A close handler takes over forwarding: finish the page's close too.
    ws.onClose((code, reason) => { sockets.splice(sockets.indexOf(socket), 1); void ws.close({ code, reason }) })
    const send = (type: string, data: Record<string, unknown>) => ws.send(JSON.stringify({ v: 1, type, seq: ++socket.seq, data: { v: 1, ...data } }))
    ws.onMessage(message => {
      const request = JSON.parse(String(message)) as { type: string; id: string; views?: string[] }
      if (request.type !== 'subscribe' && request.type !== 'unsubscribe') return
      for (const view of request.views ?? []) {
        if (request.type === 'unsubscribe') { socket.views.delete(view); continue }
        socket.views.add(view)
      }
      ws.send(JSON.stringify({ v: 1, type: 'ack', re: request.id }))
    })
    send('hello', { id: Math.random().toString(36).slice(2).padEnd(22, 'x').slice(0, 22), limits: { items: 64, views: 8 } })
  })
  return {
    requests: () => [...sockets.at(-1)?.views ?? []].map(view => view.startsWith('domestic-krw:')
      ? '?' + new URLSearchParams({ instrument: view.slice('domestic-krw:'.length) }) : ''),
    send: async (event: 'snapshot' | 'quotes', packet: Record<string, unknown>, instrument?: string) => {
      const view = instrument ? 'domestic-krw:' + instrument : 'domestic-krw'
      const socket = sockets.at(-1)
      if (!socket?.views.has(view)) throw new Error('Missing view ' + view)
      socket.ws.send(JSON.stringify({ v: 1, type: 'domestic', seq: ++socket.seq, data: { v: 1, view, snapshot: event === 'snapshot', data: packet } }))
    },
  }
}
