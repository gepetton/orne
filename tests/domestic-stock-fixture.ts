import { expect, type Page, type WebSocketRoute } from '@playwright/test'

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

type StockSample = Partial<Record<StockKey, StockFixture>>
type MinuteBars = Record<string, number[][]>
const hyperliquidKeys = Object.keys(snapshotSources) as StockKey[]

/**
 * One frame of a domestic socket view, in the shape the removed SSE stream used to send:
 * prices expire 29 s after `now` and the FX observation is one second old. The list view carries
 * the three Hyperliquid stocks plus every sampled stock (a snapshot carries all seven); a detail
 * view carries its own row, bars and flags.
 */
export function domesticViewPacket(view: string, event: 'snapshot' | 'quotes', now: number, overrides: StockSample = {},
  bars: MinuteBars = {}, approximate?: Record<string, number[]>, daily?: MinuteBars) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const instrument = view.startsWith('domestic-krw:') ? view.slice('domestic-krw:'.length) : null
  const keys = (Object.keys(names) as StockKey[]).filter(key => instrument
    ? `binance:${key}USDT` === instrument
    : event === 'snapshot' || hyperliquidKeys.includes(key) || key in overrides)
  const items = keys.map(key => {
    const stock = overrides[key] ?? defaultStock
    const coin = snapshotSources[key]
    const identity = { instrumentId: `binance:${key}USDT`, sourceInstrument: coin ? `hyperliquid:xyz:${coin}` : `binance:${key}USDT` }
    if (stock.value === null) return { ...identity, state: 'unavailable' }
    const comparison = stock.comparison
    return {
      ...identity, state: stock.state ?? 'available', value: stock.value, asOf: iso(stock.observedAt ?? now - 200),
      expiresAt: iso(stock.expiresAt ?? now + 29_000), fxObservedAt: iso(now - 1000),
      ...(comparison && {
        closesAt: comparison.closesAt ?? iso(now - 86_400_000), baselineKrw: comparison.baseline,
        absolute: comparison.absolute, percent: comparison.percent, basisFxSource: comparison.source,
      }),
    }
  })
  const source = items[0]?.sourceInstrument
  if (!instrument || !source) return { items }
  const only = (series: Record<string, unknown> | undefined) => series && { [source]: series[source] ?? [] }
  return {
    items,
    ...(event === 'snapshot' || source in bars ? { bars: only(bars) } : {}),
    ...(approximate && { approximate: only(approximate) }),
    ...(daily && { dailyBars: only(daily) }),
  }
}

/** Answers every domestic view of the display websocket with a fresh snapshot of the sample. */
export async function mockDomesticStockStream(page: Page, sample: (now: number) => StockSample = () => ({}), bars: (now: number) => MinuteBars = () => ({})) {
  const stream = await controlDomesticKrwStream(page, async view => {
    const now = await page.evaluate(() => Date.now()).catch(() => null)
    // The page may drop the view, or the socket, while the clock is read: the server sends nothing then.
    if (now === null || !stream.views().includes(view)) return
    await stream.sendView(view, 'snapshot', domesticViewPacket(view, 'snapshot', now, sample(now), bars(now)))
  })
  return stream
}

/** Sends sampled frames to every open domestic view of the display websocket. */
export async function controlDomesticStockStream(page: Page) {
  const stream = await controlDomesticKrwStream(page)
  return {
    connections: () => stream.connections(),
    close: () => stream.close(),
    send: async (event: 'snapshot' | 'quotes', sample: StockSample = {}, bars: MinuteBars = {}, approximate?: Record<string, number[]>, daily?: MinuteBars) => {
      // An open socket has no view until the page's subscribe message arrives.
      await expect.poll(() => stream.views().length, { message: 'domestic view subscribed' }).toBeGreaterThan(0)
      const now = await page.evaluate(() => Date.now())
      const views = stream.views()
      for (const view of views) await stream.sendView(view, event, domesticViewPacket(view, event, now, sample, bars, approximate, daily))
    },
  }
}

const restQuotePages = new WeakSet<Page>()

/**
 * Makes the display websocket of the page answer each newly subscribed quote key with a row, the
 * way the server's first frame does, read from the page's REST batch so a spec's price route still
 * sets the value. Without it the socket carries only domestic views.
 */
export function answerQuotesFromRest(page: Page) { restQuotePages.add(page) }

async function restQuoteRows(page: Page, keys: string[]) {
  const url = 'https://api.orne.test/api/v1/instruments/reference-prices?' + keys.map(key => 'item=' + encodeURIComponent(key)).join('&')
  return page.evaluate(async url => {
    const response = await fetch(url)
    return response.ok ? ((await response.json()) as { items?: { key: string }[] }).items ?? [] : []
  }, url).catch(() => [])
}

/**
 * Drives the domestic views of the display websocket (the SSE stream was removed on 2026-12-18).
 * requests() lists the views of the page's open socket the way the old stream URLs read: '' for the
 * list, '?instrument=…' for a detail view. connections() counts every socket opened so far.
 */
export async function controlDomesticKrwStream(page: Page, onView?: (view: string) => Promise<void> | void) {
  const sockets: { ws: WebSocketRoute; views: Set<string>; seq: number }[] = []
  let opened = 0
  await page.route(url => url.pathname === '/api/v1/site-status', route => route.fulfill({ json: {
    value: null, status: 'unavailable', reasons: [], items: [], nextBefore: null, capabilities: { unifiedStream: 1, streamSocket: 1 },
  } }))
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    const socket = { ws, views: new Set<string>(), seq: 0 }
    sockets.push(socket); opened++
    // A close handler takes over forwarding: finish the page's close too. That close reports here
    // again, and splice(-1) would then drop the page's newer socket.
    ws.onClose((code, reason) => {
      const index = sockets.indexOf(socket)
      if (index >= 0) sockets.splice(index, 1)
      void ws.close({ code, reason })
    })
    const send = (type: string, data: Record<string, unknown>) => ws.send(JSON.stringify({ v: 1, type, seq: ++socket.seq, data: { v: 1, ...data } }))
    ws.onMessage(message => {
      const request = JSON.parse(String(message)) as { type: string; id: string; items?: string[]; views?: string[] }
      if (request.type !== 'subscribe' && request.type !== 'unsubscribe') return
      for (const view of request.views ?? []) {
        if (request.type === 'unsubscribe') { socket.views.delete(view); continue }
        socket.views.add(view)
      }
      ws.send(JSON.stringify({ v: 1, type: 'ack', re: request.id }))
      const keys = request.type === 'subscribe' ? request.items ?? [] : []
      if (keys.length && restQuotePages.has(page)) void restQuoteRows(page, keys).then(rows => {
        if (rows.length && sockets.includes(socket)) send('quotes', { items: rows.map(row => ({ key: row.key, row })) })
      })
      if (request.type === 'subscribe' && onView) for (const view of request.views ?? []) void onView(view)
    })
    send('hello', { id: Math.random().toString(36).slice(2).padEnd(22, 'x').slice(0, 22), limits: { items: 64, views: 8 } })
  })
  const sendView = (view: string, event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => {
    const socket = sockets.at(-1)
    if (!socket?.views.has(view)) throw new Error('Missing view ' + view)
    socket.ws.send(JSON.stringify({ v: 1, type: 'domestic', seq: ++socket.seq, data: { v: 1, view, snapshot: event === 'snapshot', data: packet } }))
  }
  /** Reference prices of the quote keys, the way the server pushes them. */
  const sendQuotes = (rows: { key: string }[]) => {
    const socket = sockets.at(-1)
    if (!socket) throw new Error('Missing socket')
    socket.ws.send(JSON.stringify({ v: 1, type: 'quotes', seq: ++socket.seq, data: { v: 1, items: rows.map(row => ({ key: row.key, row })) } }))
  }
  return {
    sendView,
    sendQuotes,
    views: () => [...sockets.at(-1)?.views ?? []],
    connections: () => opened,
    close: async () => {
      const socket = sockets.at(-1)
      if (!socket) throw new Error('Missing socket')
      sockets.splice(sockets.indexOf(socket), 1)
      await socket.ws.close({ code: 1012, reason: 'test' })
    },
    requests: () => [...sockets.at(-1)?.views ?? []].map(view => view.startsWith('domestic-krw:')
      ? '?' + new URLSearchParams({ instrument: view.slice('domestic-krw:'.length) }) : ''),
    send: async (event: 'snapshot' | 'quotes', packet: Record<string, unknown>, instrument?: string) =>
      sendView(instrument ? 'domestic-krw:' + instrument : 'domestic-krw', event, packet),
  }
}
