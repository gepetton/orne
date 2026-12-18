import { requiredFixture } from './required-fixture'
import { mockDomesticStocks } from './domestic-stock-fixture'
import { test, expect, type WebSocketRoute } from '@playwright/test'
import type { DelayedReferenceDisplay, ReferenceChange } from '../src/lib/market/api'
import { createServer, type ServerResponse } from 'node:http'
let value: string | null = '123.45'
let krwValue: string | null | undefined
let change: ReferenceChange | null = null
let basisDate = '2026-11-13'
let closesAt: string | undefined
let currencyOverride: string | undefined
let sourceAt: string | undefined
let connections = 0
let batchRetryAfter: string | undefined
let streamRetryAfter: string | undefined
let streamKey = 'binance:CLUSDT|USD'
let reason = 'SOURCE_POLICY_UNRESOLVED'
let delayed: DelayedReferenceDisplay | null = null
const streams = new Set<ServerResponse>()
const streamKeys = new Map<ServerResponse, string[]>()
const paths: URL[] = []
function bars(at = Date.now()) {
  const minute = Math.floor(at / 60_000) * 60_000
  return Array.from({ length: 6 }, (_, i) => {
    const start = minute - (5 - i) * 60_000
    const openTime = new Date(start).toISOString()
    return {
      openTime, open: '120', high: '130', low: '119', close: '123', volume: '12', sourceVolume: { quantity: '12' },
      firstSourceAt: openTime, lastSourceAt: new Date(start + 1).toISOString(),
    }
  })
}
let rows: (ReturnType<typeof bars>[number] & { lastObservedAt?: string })[] = bars()
let retention: { policy: string; days: number; retainedFrom?: string; automaticDownsampling: boolean } | undefined
function quote(key: string) { const itemValue = key.endsWith('|KRW') && krwValue !== undefined ? krwValue : value; return { key, value: itemValue, currency: currencyOverride ?? key.split('|')[1], status: itemValue === null ? 'unavailable' : 'single_market', reasons: itemValue === null ? [reason] : [], asOf: sourceAt ?? new Date().toISOString(), change, changeBasis: { kind: /SAMSUNG|NAVER|SKHYNIX|HYUNDAI|AAPL/.test(key) ? 'regular_session_close_estimate' : 'utc_day_estimate', sessionDate: basisDate, closesAt }, display: delayed } }
function send(response: ServerResponse, full: boolean, sentAt?: string) { response.write(`event: quotes\ndata: ${JSON.stringify({ full, sentAt, items: full ? (streamKeys.get(response) ?? [streamKey]).map(quote) : [quote(streamKey)] })}\n\n`) }
// Tab-wide stream (websocket /api/v1/ws). Served only while the capabilities are advertised.
let tabCapability = false
let socketCapability = true
// In-memory domestic JSON list, advertised as `domesticSnapshot`.
let snapshotCapability = false
let snapshotFailures = 0
let snapshotValue = '61234'
const snapshotReads: number[] = []
function domesticItems(now: number, itemValue: string) {
  return [
    ['binance:SAMSUNGUSDT', 'hyperliquid:xyz:SMSN'], ['binance:SKHYNIXUSDT', 'hyperliquid:xyz:SKHX'], ['binance:HYUNDAIUSDT', 'hyperliquid:xyz:HYUNDAI'],
    ['binance:NAVERUSDT', 'binance:NAVERUSDT'], ['binance:LGELECTRONICSUSDT', 'binance:LGELECTRONICSUSDT'], ['binance:HANMIUSDT', 'binance:HANMIUSDT'],
    ['binance:SAMSUNGEMUSDT', 'binance:SAMSUNGEMUSDT'],
  ].map(([instrumentId, sourceInstrument]) => instrumentId === 'binance:LGELECTRONICSUSDT' ? { instrumentId, sourceInstrument, state: 'unavailable' } : {
    instrumentId, sourceInstrument, state: 'available', value: itemValue, asOf: new Date(now - 1000).toISOString(),
    fxObservedAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 30_000).toISOString(),
  })
}
// A websocket close code that refuses the connection (4429 address limits, 4503 capacity).
let tabRefusal: number | undefined
type TabStream = { ws: WebSocketRoute; items: Set<string>; views: Set<string>; seq: number }
const tabStreams = new Map<string, TabStream>()
const tabOpened: URL[] = []
const tabChanges: { type: string; items: string[]; views: string[] }[] = []
const tabViewFrames = new Map<string, () => Record<string, unknown>>()
function tabSend(stream: TabStream, event: string, data: Record<string, unknown>) {
  stream.ws.send(JSON.stringify({ v: 1, type: event, seq: ++stream.seq, data: { v: 1, ...data } }))
}
function tabRows(stream: TabStream, keys: Iterable<string>) {
  const items = [...keys].map(key => ({ key, row: quote(key) }))
  if (items.length) tabSend(stream, 'quotes', { items, sentAt: new Date().toISOString() })
}
function tabViews(stream: TabStream, views: Iterable<string>) {
  for (const view of views) {
    const frame = tabViewFrames.get(view)
    tabSend(stream, 'domestic', frame ? { view, snapshot: true, data: frame() } : { view, unavailable: 'SITE_MAINTENANCE' })
  }
}
function tabPatch(patch: Record<string, unknown>, key = streamKey) {
  tabStreams.forEach(stream => { if (stream.items.has(key)) tabSend(stream, 'quotes', { items: [{ key, patch }], sentAt: new Date().toISOString() }) })
}
// MessagePack writer for binary frames (string keys; the client also accepts dictionary codes).
function pack(value: unknown): Buffer {
  if (value === null) return Buffer.from([0xc0])
  if (typeof value === 'boolean') return Buffer.from([value ? 0xc3 : 0xc2])
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 0 && value < 128) return Buffer.from([value])
    const out = Buffer.alloc(9); out[0] = 0xd3; out.writeBigInt64BE(BigInt(value), 1); return out
  }
  if (typeof value === 'string') {
    const bytes = Buffer.from(value)
    return Buffer.concat([bytes.length < 32 ? Buffer.from([0xa0 | bytes.length]) : Buffer.from([0xd9, bytes.length]), bytes])
  }
  if (Array.isArray(value)) return Buffer.concat([Buffer.from([0x90 | value.length]), ...value.map(pack)])
  const entries = Object.entries(value as Record<string, unknown>)
  return Buffer.concat([Buffer.from([0x80 | entries.length]), ...entries.flatMap(([key, item]) => [pack(key), pack(item)])])
}
function tabPatchBinary(patch: Record<string, unknown>, keyRef: string | number) {
  tabStreams.forEach(stream => stream.ws.send(pack([1, 2, ++stream.seq, [Date.now(), [[keyRef, 1, patch]]]])))
}
function routeTabSocket(ws: WebSocketRoute) {
  tabOpened.push(new URL(ws.url()))
  if (tabRefusal) {
    ws.send(JSON.stringify({ v: 1, type: 'error', code: 'STREAM_CAPACITY_REACHED', retryAfter: 3 }))
    void ws.close({ code: tabRefusal, reason: 'refused' }); return
  }
  const id = Math.random().toString(36).slice(2).padEnd(22, 'x').slice(0, 22)
  const stream: TabStream = { ws, items: new Set(), views: new Set(), seq: 0 }
  tabStreams.set(id, stream)
  // A close handler takes over forwarding: finish the page's close too.
  ws.onClose((code, reason) => { tabStreams.delete(id); void ws.close({ code, reason }) })
  ws.onMessage(message => {
    const request = JSON.parse(String(message)) as { type: string; id: string; items?: string[]; views?: string[] }
    if (request.type !== 'subscribe' && request.type !== 'unsubscribe') return
    const items = request.items ?? [], views = request.views ?? []
    tabChanges.push({ type: request.type, items, views })
    const subscribe = request.type === 'subscribe'
    const added = subscribe ? items.filter(key => !stream.items.has(key)) : []
    items.forEach(key => subscribe ? stream.items.add(key) : stream.items.delete(key))
    views.forEach(view => subscribe ? stream.views.add(view) : stream.views.delete(view))
    ws.send(JSON.stringify({ v: 1, type: 'ack', re: request.id, items: stream.items.size, views: stream.views.size }))
    tabRows(stream, added)
    if (subscribe) tabViews(stream, views)
  })
  tabSend(stream, 'hello', { id, limits: { items: 64, views: 8 } })
}
const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5184')
  const url = new URL(requiredFixture(req.url), 'http://127.0.0.1:5195'); paths.push(url)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' }); res.end(); return
  }
  if (url.pathname === '/api/v1/site-status') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ maintenance: false, version: 0, updatedAt: null, capabilities: { arenaEntryExits: 1, ...(tabCapability && { unifiedStream: 1 }), ...(tabCapability && socketCapability && { streamSocket: 1 }), ...(snapshotCapability && { domesticSnapshot: 1 }) } })); return
  }
  if (url.pathname === '/api/v1/market-display/domestic-krw/quotes') {
    snapshotReads.push(Date.now())
    if (snapshotFailures > 0) { snapshotFailures--; res.writeHead(503, { 'Content-Type': 'application/json' }); res.end('{"code":"DISPLAY_QUOTE_NOT_READY"}'); return }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=2' })
    res.end(JSON.stringify({ v: 1, view: 'domestic-krw', snapshot: true, data: { items: domesticItems(Date.now(), snapshotValue) } })); return
  }
  const retryAfter = url.pathname.endsWith('/reference-prices/stream') ? streamRetryAfter
    : url.pathname.endsWith('/reference-prices') ? batchRetryAfter : undefined
  if (retryAfter) {
    res.writeHead(429, { 'Retry-After': retryAfter, 'Access-Control-Expose-Headers': 'Retry-After' })
    res.end(); return
  }
  if (url.pathname.endsWith('/reference-prices/stream')) {
    connections++; res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); streams.add(res); streamKeys.set(res, url.searchParams.getAll('item')); send(res, true)
    req.on('close', () => { streams.delete(res); streamKeys.delete(res) }); return
  }
  res.setHeader('Content-Type', 'application/json')
  if (url.pathname.endsWith('/reference-prices')) { res.end(JSON.stringify({ items: url.searchParams.getAll('item').map(quote) })); return }
  if ((url.pathname.endsWith('/candles') || url.pathname.endsWith('/reference-bars'))) {
    const after = url.searchParams.get('after')
    res.end(JSON.stringify({ status: 'available', reasons: [], barType: url.pathname.endsWith('/reference-bars') ? 'sampled_converted_reference' : 'exchange_trade_ohlcv', nextBefore: null, retention,
      items: rows.filter(r => !after || Date.parse(r.openTime) >= Date.parse(after)) })); return
  }
  res.statusCode = 503; res.end('{}')
})
test.beforeAll(async () => { await new Promise<void>(resolve => server.listen(5195, '127.0.0.1', resolve)) })
test.afterAll(async () => { streams.forEach(s => s.end()); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) })
test.beforeEach(() => { snapshotCapability = false; snapshotFailures = 0; snapshotValue = '61234'; snapshotReads.length = 0; tabCapability = false; socketCapability = true; tabRefusal = undefined; tabStreams.clear(); tabOpened.length = 0; tabChanges.length = 0; tabViewFrames.clear(); batchRetryAfter = undefined; streamRetryAfter = undefined; value = '123.45'; krwValue = undefined; change = null; closesAt = undefined; currencyOverride = undefined; sourceAt = undefined; basisDate = '2026-11-13'; retention = undefined; delayed = null; reason = 'SOURCE_POLICY_UNRESOLVED'; streamKey = 'binance:CLUSDT|USD'; paths.length = 0; connections = 0; rows = bars() })
test.beforeEach(async ({ page }) => { await page.routeWebSocket(/\/api\/v1\/ws/, routeTabSocket) })
test('real event stream updates price, clears revoked data, and reconnects with full snapshot', async ({ page }) => {
  await page.goto('/markets/wti-spot')
  const price = page.locator('[data-testid="quote-price"]')
  await expect(price).toContainText('123.45')
  await expect.poll(() => streams.size).toBe(1)
  value = '125.50'; streams.forEach(s => send(s, false)); await expect(price).toContainText('125.50')
  value = null; streams.forEach(s => send(s, false)); await expect(price).toHaveCount(0)
  streams.forEach(s => s.end()); value = '126.25'
  await expect.poll(() => connections, { timeout: 10000 }).toBeGreaterThan(1)
  await expect(price).toContainText('126.25')
  expect(paths.some(p => p.pathname.endsWith('/reference-price'))).toBe(false)
  await page.goto('/about'); await expect.poll(() => streams.size).toBe(0)
})
for (const limited of ['batch', 'stream'] as const) {
  test(`${limited} Retry-After holds quote requests across tab visibility and route changes`, async ({ page }) => {
    await page.clock.install()
    await page.goto('/markets/wti-spot')
    const price = page.getByTestId('quote-price')
    await expect(price).toContainText('123.45')
    await expect.poll(() => streams.size).toBe(1)
    const isQuote = (url: URL) => /\/reference-prices(?:\/stream)?$/.test(url.pathname)
    const received429 = page.waitForResponse(r => r.status() === 429 && isQuote(new URL(r.url())))
    if (limited === 'batch') batchRetryAfter = '40'
    else streamRetryAfter = new Date(await page.evaluate(() => Date.now()) + 40_000).toUTCString()
    streams.forEach(s => s.end())
    if (limited === 'stream') {
      await expect.poll(() => streams.size).toBe(0)
      await page.clock.runFor(3600)
    }
    await received429
    await page.clock.runFor(100)
    await expect(price).toContainText('123.45')
    const count = () => paths.filter(isQuote).length
    const previous = count()
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.evaluate(() => { history.pushState(null, '', '/about'); dispatchEvent(new PopStateEvent('popstate')) })
    await expect(price).toHaveCount(0)
    await page.evaluate(() => { history.pushState(null, '', '/markets/wti-spot'); dispatchEvent(new PopStateEvent('popstate')) })
    await page.clock.fastForward(25_000)
    expect(count()).toBe(previous)
    batchRetryAfter = undefined; streamRetryAfter = undefined; value = '147.55'
    await page.clock.fastForward(16_000)
    await expect(price).toContainText('147.55')
  })
}
test('server quota and capacity codes pause only their matching market reads', async ({ page }) => {
  await page.goto('/privacy')
  await page.clock.install()
  const requests: string[] = []
  let refusal: { status: number; code: string } | undefined
  await page.route('http://127.0.0.1:5195/api/v1/**', route => {
    const url = new URL(route.request().url())
    requests.push(url.pathname + url.search)
    if (!refusal) return route.fulfill({ json: {} })
    const { status, code } = refusal
    refusal = undefined
    return route.fulfill({ status, headers: {
      'Content-Type': 'application/problem+json', 'Retry-After': '20',
      'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After',
    }, body: JSON.stringify({ code }) })
  })
  const read = (path: string) => page.evaluate(async target => {
    const modulePath = '/src/lib/market/http.ts'
    const { marketGet } = await import(modulePath)
    try { await marketGet(target, new AbortController().signal); return 'ok' }
    catch (error) { return error instanceof Error ? error.message : 'unexpected' }
  }, path)
  const candle = '/instruments/demo/candles'
  const macro = '/macro/series/demo/observations'
  const multi = '/instruments/reference-prices?item=a&item=b'
  const single = '/instruments/reference-prices?item=a'
  const stream = '/instruments/reference-prices/stream?item=a'
  const macroMulti = '/macro/snapshot?seriesId=a%2Cb'
  refusal = { status: 429, code: 'STREAM_PEER_CONNECTION_LIMIT' }
  expect(await read(stream)).toBe('API_429')
  expect(await read(stream)).toBe('API_429')
  expect(await read(single)).toBe('ok')
  expect(await read(multi)).toBe('ok')
  expect(requests).toHaveLength(3)

  refusal = { status: 503, code: 'READ_GROUP_CAPACITY' }
  expect(await read(candle)).toBe('API_503')
  for (const path of [macro, '/fx/reference-rates/usd/observations', '/releases/abc/revisions',
    '/macro/series/demo/observations/2026-11/revisions', '/indices/kospi-estimate/history']) {
    expect(await read(path)).toBe('API_503')
  }
  expect(await read(multi)).toBe('ok')
  expect(requests).toHaveLength(5)

  await page.clock.fastForward(20_001)
  refusal = { status: 503, code: 'READ_TOTAL_CAPACITY' }
  expect(await read(macroMulti)).toBe('API_503')
  expect(await read(multi)).toBe('API_503')
  expect(await read(candle)).toBe('API_503')
  expect(await read(single)).toBe('ok')
  expect(requests).toHaveLength(7)
  await page.clock.fastForward(20_001)
  expect(await read(candle)).toBe('ok')
  expect(await read(stream)).toBe('ok')
  expect(requests).toHaveLength(9)
})

test('an overloaded quote stream keeps REST prices usable across remounts and reconnects after its deadline', async ({ page }) => {
  await page.clock.install()
  let calls = 0
  await page.route('**/instruments/reference-prices/stream?**', route => {
    calls++
    if (calls > 1) return route.continue()
    return route.fulfill({ status: 503, headers: {
      'Content-Type': 'application/problem+json', 'Retry-After': '40',
      'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After',
    }, body: JSON.stringify({ detail: 'STREAM_CAPACITY_REACHED' }) })
  })
  await page.goto('/markets/wti-spot')
  const price = page.getByTestId('quote-price')
  await expect(price).toContainText('123.45')
  await page.clock.runFor(100)
  value = '149.25'
  await page.evaluate(() => { history.pushState(null, '', '/about'); dispatchEvent(new PopStateEvent('popstate')) })
  await expect(price).toHaveCount(0)
  await page.evaluate(() => { history.pushState(null, '', '/markets/wti-spot'); dispatchEvent(new PopStateEvent('popstate')) })
  await expect(price).toContainText('149.25')
  await page.clock.fastForward(30_000)
  expect(calls).toBe(1)
  await page.clock.fastForward(10_100)
  await expect.poll(() => connections).toBe(1)
  value = '151.50'
  streams.forEach(s => send(s, false))
  await expect(price).toContainText('151.50')
})

test('a stream interruption reuses its in-flight quote snapshot', async ({ page }) => {
  await page.goto('/privacy')
  const batchUrl = /\/instruments\/reference-prices\?/
  let requests = 0
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route(batchUrl, async route => {
    requests++
    await pending
    await route.continue()
  })
  try {
    await page.evaluate(async () => {
      const modulePath = '/src/lib/market/stream.ts'
      const { subscribeMarketQuotes } = await import(modulePath)
      subscribeMarketQuotes(['wti-spot'], () => {})
    })
    await expect.poll(() => requests).toBe(1)
    await expect.poll(() => streams.size).toBe(1)
    streams.forEach(s => s.end())
    await expect.poll(() => streams.size).toBe(0)
    await page.waitForTimeout(100)
    expect(requests).toBe(1)
  } finally { release() }
})
test('providers in one tab share one quote stream and regroup their keys', async ({ page }) => {
  await page.goto('/privacy')
  type Window = { received: Record<string, string[]>; stops: Record<string, () => void> }
  await page.evaluate(async () => {
    const modulePath = '/src/lib/market/stream.ts'
    const { subscribeMarketQuotes } = await import(modulePath)
    const state = window as unknown as Window
    state.received = {}; state.stops = {}
    const join = (name: string, ids: string[]) => {
      state.received[name] = []
      state.stops[name] = subscribeMarketQuotes(ids, (quotes: Record<string, { value: string | null }>) => {
        for (const [id, quote] of Object.entries(quotes)) state.received[name]?.push(`${id}=${quote.value}`)
      })
    }
    Object.assign(window, { join })
    join('wti', ['wti-spot'])
    join('brent', ['brent-spot'])
  })
  const received = (name: string) => page.evaluate(key => (window as unknown as Window).received[key] ?? [], name)
  const keys = () => [...streamKeys.values()].map(items => [...items].sort().join(','))
  await expect.poll(keys).toEqual(['binance:BZUSDT|USD,binance:CLUSDT|USD'])
  await expect.poll(() => received('brent')).toContain('brent-spot=123.45')
  expect(connections).toBe(1)
  value = '130.00'; streams.forEach(s => send(s, false))
  await expect.poll(() => received('wti')).toContain('wti-spot=130.00')
  expect((await received('wti')).every(item => item.startsWith('wti-spot='))).toBe(true)
  expect((await received('brent')).every(item => item.startsWith('brent-spot='))).toBe(true)

  // A provider for keys the tab already receives gets the last value without a new connection.
  await page.evaluate(() => (window as unknown as { join: (name: string, ids: string[]) => void }).join('second', ['wti-spot']))
  await expect.poll(() => received('second')).toEqual(['wti-spot=130.00'])
  expect(connections).toBe(1)

  await page.evaluate(() => (window as unknown as Window).stops.brent?.())
  await expect.poll(keys).toEqual(['binance:CLUSDT|USD'])
  expect(connections).toBe(2)
  await page.evaluate(() => { const { stops } = window as unknown as Window; stops.wti?.(); stops.second?.() })
  await expect.poll(() => streams.size).toBe(0)
})
test('the tab-wide stream carries patched quotes and changes keys without reconnecting', async ({ page }) => {
  tabCapability = true
  await page.goto('/markets/wti-spot')
  const price = page.getByTestId('quote-price')
  await expect(price).toContainText('123.45')
  await expect.poll(() => tabStreams.size).toBe(1)
  expect(connections).toBe(0)
  expect(tabOpened[0]?.searchParams.get('encoding')).toBe('msgpack')
  await expect.poll(() => tabChanges[0]?.items ?? []).toContain('binance:CLUSDT|USD')
  const initial = tabChanges.length
  tabPatch({ value: '125.50', asOf: new Date().toISOString() })
  await expect(price).toContainText('125.50')

  await page.evaluate(async () => {
    const modulePath = '/src/lib/market/stream.ts'
    const { subscribeMarketQuotes } = await import(modulePath)
    const received: string[] = []
    Object.assign(window, { brent: received })
    subscribeMarketQuotes(['brent-spot'], (quotes: Record<string, { value: string | null }>) => {
      for (const [id, quote] of Object.entries(quotes)) received.push(`${id}=${quote.value}`)
    })
  })
  await expect.poll(() => page.evaluate(() => (window as unknown as { brent: string[] }).brent)).toEqual(['brent-spot=123.45'])
  expect(tabChanges.slice(initial)).toEqual([{ type: 'subscribe', items: ['binance:BZUSDT|USD'], views: [] }])
  expect(tabOpened).toHaveLength(1)
  expect(connections).toBe(0)
  // A patch without its row restarts the stream from full rows.
  tabStreams.forEach(stream => tabSend(stream, 'quotes', { items: [{ key: 'binance:CLUSDT|XYZ', patch: { value: '1' } }] }))
  await expect.poll(() => tabOpened.length, { timeout: 10_000 }).toBe(2)
  await expect.poll(() => [...tabChanges.at(-1)?.items ?? []].sort()).toEqual(['binance:BZUSDT|USD', 'binance:CLUSDT|KRW', 'binance:CLUSDT|USD'])
  await expect(price).toContainText('123.45')
  await page.goto('/about')
  await expect.poll(() => tabStreams.size).toBe(0)
})

test('binary frames decode to the same patches as JSON', async ({ page }) => {
  tabCapability = true
  await page.goto('/markets/wti-spot')
  const price = page.getByTestId('quote-price')
  await expect(price).toContainText('123.45')
  await expect.poll(() => tabStreams.size).toBe(1)
  // Patch only a row this connection has delivered.
  await expect.poll(() => tabChanges[0]?.items ?? []).toContain(streamKey)
  // The first use of a key carries the key; later frames refer to it by index.
  tabPatchBinary({ value: '126.75', asOf: new Date().toISOString() }, streamKey)
  await expect(price).toContainText('126.75')
  tabPatchBinary({ value: '126.80' }, 0)
  await expect(price).toContainText('126.80')
  expect(tabOpened).toHaveLength(1)
})

test('without the socket capability quotes stay on the dedicated stream', async ({ page }) => {
  tabCapability = true
  socketCapability = false
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-price')).toContainText('123.45')
  await expect.poll(() => streams.size).toBe(1)
  expect(tabOpened).toHaveLength(0)
  value = '127.25'; streams.forEach(s => send(s, false))
  await expect(page.getByTestId('quote-price')).toContainText('127.25')
})

test('a refused socket keeps REST prices and reconnects after the refusal wait', async ({ page }) => {
  tabCapability = true
  tabRefusal = 4503
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-price')).toContainText('123.45')
  await expect.poll(() => tabOpened.length).toBe(1)
  const refusedAt = Date.now()
  // No SSE fallback: the socket is tried again after the refusal's retryAfter.
  tabRefusal = undefined
  await expect.poll(() => tabStreams.size, { timeout: 10_000 }).toBe(1)
  expect(Date.now() - refusedAt).toBeGreaterThanOrEqual(2_000)
  expect(streams.size).toBe(0)
  tabPatch({ value: '127.50', asOf: new Date().toISOString() })
  await expect(page.getByTestId('quote-price')).toContainText('127.50')
})

test('a domestic view rides the tab-wide stream and falls back while it is refused', async ({ page }) => {
  tabCapability = true
  let dedicated = 0
  await page.route('**/market-view/domestic-krw-stream*', route => { dedicated++; return route.fulfill({ status: 503 }) })
  await page.goto('/')
  await expect.poll(() => [...tabStreams.values()].some(stream => stream.views.has('domestic-krw'))).toBe(true)
  // Maintenance: the view is refused and the dedicated stream is tried instead.
  await expect.poll(() => dedicated).toBeGreaterThan(0)
  const now = await page.evaluate(() => Date.now())
  tabViewFrames.set('domestic-krw', () => ({ items: [
    ['binance:SAMSUNGUSDT', 'hyperliquid:xyz:SMSN'], ['binance:SKHYNIXUSDT', 'hyperliquid:xyz:SKHX'], ['binance:HYUNDAIUSDT', 'hyperliquid:xyz:HYUNDAI'],
    ['binance:NAVERUSDT', 'binance:NAVERUSDT'], ['binance:LGELECTRONICSUSDT', 'binance:LGELECTRONICSUSDT'], ['binance:HANMIUSDT', 'binance:HANMIUSDT'],
    ['binance:SAMSUNGEMUSDT', 'binance:SAMSUNGEMUSDT'],
  ].map(([instrumentId, sourceInstrument]) => ({
    instrumentId, sourceInstrument, state: 'available', value: '61234', asOf: new Date(now - 1000).toISOString(),
    fxObservedAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 30_000).toISOString(),
  })) }))
  tabStreams.forEach(stream => tabViews(stream, ['domestic-krw']))
  await expect(page.locator('[data-live-quote="demo-hyundai"] [data-price-value]').first()).toHaveAttribute('data-price-value', '61234')
  const settled = dedicated
  await page.waitForTimeout(4000)
  expect(dedicated).toBe(settled)
})
test('a brief unavailable frame with the same last display keeps the domestic comparison as delayed', async ({ page }) => {
  tabCapability = true
  await page.goto('/')
  await expect.poll(() => [...tabStreams.values()].some(stream => stream.views.has('domestic-krw'))).toBe(true)
  const now = await page.evaluate(() => Date.now())
  const asOf = new Date(now - 1000).toISOString(), fxObservedAt = new Date(now - 600_000).toISOString()
  const naver = (state: Record<string, unknown>) => ({ instrumentId: 'binance:NAVERUSDT', sourceInstrument: 'binance:NAVERUSDT', ...state })
  tabViewFrames.set('domestic-krw', () => ({ items: domesticItems(now, '61234').map(item => item.instrumentId !== 'binance:NAVERUSDT' ? item : naver({
    state: 'available', value: '140000', asOf, fxObservedAt, expiresAt: new Date(now + 50_000).toISOString(),
    closesAt: '2026-12-05T06:30:00+00:00', baselineKrw: '135000', absolute: '5000', percent: '3.70', basisFxSource: 'provider',
  })) }))
  tabStreams.forEach(stream => tabViews(stream, ['domestic-krw']))
  const card = page.locator('[data-live-quote="demo-naver"]').first()
  await expect(card).toContainText('+3.70%')
  await expect(card).toHaveAttribute('data-live-status', 'single_market')
  const pause = (value: string) => tabStreams.forEach(stream => tabSend(stream, 'domestic', { view: 'domestic-krw', snapshot: false, data: { items: [
    naver({ state: 'unavailable', lastDisplay: { usage: 'display_only', value, asOf, fxObservedAt } }),
  ] } }))
  // The same displayed price: the comparison stays, marked delayed.
  pause('140000')
  await expect(card).toHaveAttribute('data-live-status', 'delayed')
  await expect(card).toContainText('+3.70%')
  await expect(card.locator('[data-price-value]').first()).toHaveAttribute('data-price-value', '140000')
  // A different last display never inherits the old comparison.
  pause('139000')
  await expect(card.locator('[data-price-value]').first()).toHaveAttribute('data-price-value', '139000')
  await expect(card).not.toContainText('%')
})
test('a down domestic stream polls the JSON snapshot every few seconds, backs off on failure, and stops on recovery', async ({ page }) => {
  test.setTimeout(60_000)
  tabCapability = true
  snapshotCapability = true
  snapshotFailures = 1
  await page.route('**/market-view/domestic-krw-stream*', route => route.fulfill({ status: 503 }))
  await page.goto('/')
  const naver = page.locator('[data-live-quote="demo-naver"] [data-price-value]').first()
  // One failed read, a doubled wait, then reads every four seconds.
  await expect.poll(() => snapshotReads.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
  await expect(naver).toHaveAttribute('data-price-value', '61234')
  const [first = 0, second = 0, third = 0] = snapshotReads
  expect(second - first).toBeGreaterThanOrEqual(7_500)
  expect(third - second).toBeGreaterThanOrEqual(3_000)
  expect(third - second).toBeLessThanOrEqual(5_500)
  snapshotValue = '62000'
  await expect(naver).toHaveAttribute('data-price-value', '62000', { timeout: 6_000 })
  // The stream serves the view again: the poll stops at once.
  const now = await page.evaluate(() => Date.now())
  tabViewFrames.set('domestic-krw', () => ({ items: domesticItems(now, '70000') }))
  tabStreams.forEach(stream => tabViews(stream, ['domestic-krw']))
  await expect(naver).toHaveAttribute('data-price-value', '70000')
  const settled = snapshotReads.length
  await page.waitForTimeout(6_000)
  expect(snapshotReads.length).toBe(settled)
})
test('refresh retains the chart silently on failure and recovers with the overlapping tail', async ({ page }) => {
  value = null; reason = 'STALE_INPUT'
  await page.clock.install()
  await page.goto('/markets/wti-spot')
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('1m')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '6')
  const isDelta = (url: URL) => url.pathname.endsWith('/reference-bars') && url.searchParams.has('after')
  await page.route(isDelta, route => route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, json: {} }), { times: 1 })
  const failed = page.waitForResponse(response => isDelta(new URL(response.url())) && response.status() === 503)
  await page.clock.fastForward(16000)
  await failed
  await page.clock.runFor(100)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '6')
  await expect(page.getByText('차트 갱신에 실패했습니다.', { exact: false })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '다시 불러오기', exact: true })).toHaveCount(0)
  rows.push({ ...requiredFixture(rows.at(-1)), openTime: new Date(Date.parse(requiredFixture(rows.at(-1)).openTime) + 60000).toISOString() })
  await page.clock.fastForward(16000)
  await expect.poll(() => paths.some(p => p.searchParams.has('after'))).toBe(true)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '7')
  const delta = requiredFixture(paths.find(p => p.searchParams.has('after')))
  expect(delta.searchParams.get('after')).toBe(rows[4].openTime)
  expect(delta.searchParams.has('before')).toBe(false)
})

test('last reference stays quiet, revoked data clears, and fresh recovery replaces it', async ({ page }) => {
  streamKey = 'binance:CLUSDT|USD'
  await page.goto('/markets/wti-spot')
  const price = page.getByTestId('quote-price')
  await expect(price).toContainText('123')
  const at = new Date(Date.now() - 60000).toISOString()
  value = null; reason = 'INPUT_TIME_SKEW'; delayed = { state: 'delayed', usage: 'display_only', currency: 'USD', value: '120', asOf: at, expiresAt: new Date(Date.parse(at) + 300000).toISOString() }
  streams.forEach(s => send(s, false))
  await expect(price).toContainText('120')
  await expect(page.getByText('갱신 지연', { exact: false })).toHaveCount(0)
  await expect(price).toHaveAttribute('data-delayed-as-of', at)
  await expect(price).not.toHaveAttribute('title', /./)
  reason = 'SOURCE_POLICY_UNRESOLVED'; streams.forEach(s => send(s, false))
  await expect(price).toHaveCount(0)
  value = '125'; delayed = null; streams.forEach(s => send(s, false))
  await expect(price).toContainText('125')
  await expect(page.getByText('갱신 지연 · 마지막 정상값 (주문 기준가 아님)')).toHaveCount(0)
})
test('last display remains after the former expiry without changing its source time', async ({ page }) => {
  streamKey = 'binance:CLUSDT|USD'
  const at = new Date(Date.now() - 295000).toISOString()
  value = null; reason = 'INPUT_TIME_SKEW'; delayed = { state: 'delayed', usage: 'display_only', currency: 'USD', value: '120', asOf: at, expiresAt: new Date(Date.parse(at) + 300000).toISOString() }
  await page.clock.install()
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-price')).toContainText('120')
  await page.clock.fastForward(6000)
  await expect(page.getByTestId('quote-price')).toContainText('120')
  await expect(page.getByTestId('quote-price')).toHaveAttribute('data-delayed-as-of', at)
})

test('chart keeps retention guidance in the price guide until the user reaches the saved cutoff', async ({ page }) => {
  const day = 86_400_000
  const now = Date.now()
  const cutoff = (Math.floor(now / day) - 90) * day
  // This test inspects stored history. An independent, fresh quote can open a provisional minute bar.
  sourceAt = new Date(now - 120_000).toISOString()
  retention = { policy: 'market-history-v1', days: 90, retainedFrom: new Date(cutoff).toISOString(), automaticDownsampling: false }
  await page.goto('/markets/wti-spot')
  const requests = () => paths.filter(p => p.pathname.endsWith('/candles') || p.pathname.endsWith('/reference-bars'))
  const span = (p: URL) => Date.parse(requiredFixture(p.searchParams.get('to'))) - Date.parse(requiredFixture(p.searchParams.get('from')))
  await expect.poll(() => requests().some(p => span(p) === 90 * day)).toBe(true)
  expect(span(requests()[0])).toBe(31 * day)
  const hint = page.getByTestId('chart-retention')
  const canvas = page.getByRole('group', { name: /^가격과 거래량 차트/ })
  await expect(hint).toHaveCount(0)
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('최근 90일까지')
  await expect(page.getByRole('dialog')).toContainText('5분봉 이상')
  await page.keyboard.press('Escape')
  await canvas.press('Home')
  await expect(hint).toHaveCount(0)

  const recent = requiredFixture(rows.at(-1))
  rows = [
    { ...recent, openTime: new Date(cutoff + 12 * 3600_000).toISOString() },
    ...Array.from({ length: 220 }, (_, index) => ({
      ...recent, openTime: new Date(Date.parse(recent.openTime) - (219 - index) * 60_000).toISOString(),
    })),
  ]
  await page.reload()
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '221')
  await expect(hint).toHaveCount(0)
  const bounds = requiredFixture(await canvas.boundingBox())
  expect(bounds).not.toBeNull()
  await page.mouse.move(bounds.x + 100, bounds.y + 120)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 480, bounds.y + 120, { steps: 12 })
  await page.mouse.up()
  await expect(hint).toHaveText('90일 이전을 보려면 5분봉 이상을 선택하세요.')
  await canvas.press('End')
  await expect(hint).toHaveCount(0)
  await canvas.press('Home')
  await expect(hint).toBeVisible()
  await expect(page.getByRole('combobox', { name: '봉 주기' })).toHaveValue('1m')
  expect(requests().every(p => p.searchParams.get('interval') === '1m')).toBe(true)
})

test('fixed daily change appears through SSE and clears when comparison evidence is missing', async ({ page }) => {
  await page.goto('/markets/wti-spot')
  await expect.poll(() => streams.size).toBe(1)
  const changeLabel = page.getByTestId('quote-change')
  await expect(changeLabel).toBeEmpty()
  change = { absolute: '12.345', percent: '10' }
  streams.forEach(s => send(s, false))
  await expect(changeLabel).toHaveText('(+10.00%)')
  await expect(changeLabel.locator('..')).toHaveClass(/market-up/)
  change = { absolute: '-12.345', percent: '-10' }
  streams.forEach(s => send(s, false))
  await expect(changeLabel).toHaveText('(-10.00%)')
  await expect(changeLabel.locator('..')).toHaveClass(/market-down/)
  change = null
  streams.forEach(s => send(s, false))
  await expect(changeLabel).toBeEmpty()
  await expect(page.getByTestId('quote-price')).toContainText('123.45')
  change = { absolute: '0', percent: '0' }
  streams.forEach(s => send(s, false))
  await expect(changeLabel).toContainText('0.00%')
  await expect(changeLabel.locator('..')).not.toHaveClass(/market-up|market-down/)
})


test('stock fixed close date survives SSE and missing anchor never becomes zero', async ({ page }) => {
  streamKey = 'binance:AAPLUSDT|USD'
  change = { absolute: '14000', percent: '10' }
  await page.goto('/markets/demo-aapl-usdc')
  await expect(page.getByTestId('quote-change')).toHaveText('(+10.00%)')
  await expect(page.getByTestId('quote-absolute')).toHaveText('+14,000.00')
  await expect(page.locator('.detail-change-basis')).toHaveText('마감 대비')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await page.getByRole('dialog').getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('region', { name: '애플 가격 기준' })).toContainText('당시 환율')
  await page.goBack()
  await expect(page.getByTestId('quote-change')).toHaveText('(+10.00%)')
  change = null; streams.forEach(s => send(s, false))
  await expect(page.getByTestId('quote-change')).toBeEmpty()
  await expect(page.locator('.detail-change-basis')).toHaveText('마감 비교 기준 미확보')
  await expect(page.getByTestId('quote-price')).toContainText('123')
})

test('UTC daily basis rolls with the snapshot and aging retains zero change', async ({ page }) => {
  sourceAt = new Date().toISOString()
  await page.clock.install(); await page.clock.pauseAt(new Date())
  streamKey = 'binance:CLUSDT|USD'; change = { absolute: '5', percent: '4.22' }
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-change')).toHaveText('(+4.22%)')
  await expect(page.locator('.detail-change-basis')).toHaveText('2026-11-13 오전 9시(KST) 기준 대비')
  basisDate = '2026-11-14'; change = { absolute: '0', percent: '0' }; streams.forEach(s => send(s, false))
  await expect(page.locator('.detail-change-basis')).toHaveText('2026-11-14 오전 9시(KST) 기준 대비')
  await expect(page.getByTestId('quote-change')).toHaveText('(0.00%)')
  // Keep the stream alive while the observation itself ages across the threshold.
  for (let i = 0; i < 3; i++) {
    await page.clock.fastForward(20_000)
    streams.forEach(s => s.write('event: heartbeat\ndata: {}\n\n'))
    await page.clock.runFor(50)
  }
  await page.clock.runFor(1100)
  await expect(page.getByTestId('quote-change')).toHaveText('(0.00%)')
  await expect(page.getByTestId('quote-price')).toContainText('$123.45')
  await expect(page.getByTestId('quote-price')).toHaveAttribute('data-delayed-as-of', /\S/)
})
test('home retains signed amount and percentage with fixed daily comparison', async ({ page }) => {
  streamKey = 'binance:CLUSDT|USD'; change = { absolute: '14000', percent: '10' }
  await page.goto('/')
  const row = page.locator('[data-live-quote="wti-spot"]').first()
  await expect(row.getByTestId('quote-absolute')).toHaveText('+14,000.00')
  await expect(row).toContainText('+10.00%')
  change = { absolute: '-14000', percent: '-10' }; streams.forEach(s => send(s, false))
  await expect(row.getByTestId('quote-absolute')).toHaveText('-14,000.00')
  await expect(row.locator('.market-featured-change')).toHaveClass(/market-down/)
})

test('home retains an observed price for aging-only responses, but clears policy revocation', async ({ page }) => {
  streamKey = 'binance:CLUSDT|USD'
  await page.goto('/')
  const quote = page.locator('[data-live-quote="wti-spot"]')
  await expect(quote.locator('[data-price-value]')).toHaveAttribute('data-price-value', '123.45')
  value = null; reason = 'STALE_INPUT'; delayed = null; streams.forEach(s => send(s, false))
  await expect(quote).toHaveAttribute('data-live-status', 'delayed')
  await expect(quote.locator('[data-price-value]')).toHaveAttribute('data-price-value', '123.45')
  await expect(quote).not.toContainText('갱신 지연')
  await expect(quote).not.toHaveAttribute('title', /./)

  reason = 'SOURCE_POLICY_UNRESOLVED'; streams.forEach(s => send(s, false))
  await expect(quote.locator('[data-price-value]')).toHaveCount(0)
  value = '126.50'; streams.forEach(s => send(s, false))
  await expect(quote.locator('[data-price-value]')).toHaveAttribute('data-price-value', '126.5')
})


test('a complete snapshot survives skew without mixing a different display price, then recovers atomically', async ({ page }) => {
  streamKey = 'binance:CLUSDT|USD'; value = '177019.34'; change = { absolute: '-9613', percent: '-5.15' }
  await page.goto('/markets/wti-spot')
  const price = page.getByTestId('quote-price')
  await expect(price).toContainText('177,019')
  await expect(page.getByTestId('quote-change')).toHaveText('(-5.15%)')
  value = null; reason = 'INPUT_TIME_SKEW'
  const at = new Date(Date.now() - 60000).toISOString()
  delayed = { state: 'delayed', usage: 'display_only', currency: 'USD', value: '180000', asOf: at, expiresAt: new Date(Date.parse(at) + 300000).toISOString() }
  streams.forEach(s => send(s, false))
  await expect(price).toHaveAttribute('data-delayed-as-of', /\S/)
  await expect(price).toContainText('177,019')
  await expect(page.getByTestId('quote-absolute')).toHaveText('-9,613.00')
  await expect(page.getByTestId('quote-change')).toHaveText('(-5.15%)')
  value = '188000'; delayed = null; change = { absolute: '1368', percent: '0.73' }; streams.forEach(s => send(s, false))
  await expect(price).toContainText('188,000')
  await expect(page.getByTestId('quote-absolute')).toHaveText('+1,368.00')
  await expect(page.getByTestId('quote-change')).toHaveText('(+0.73%)')
})

test('home retains complete zero change on aging, but a changed basis discards the old comparison', async ({ page }) => {
  change = { absolute: '0', percent: '0' }
  await page.goto('/')
  const row = page.locator('[data-live-quote="wti-spot"]')
  await expect(row.locator('.market-featured-change')).toHaveText('0.00(0.00%)')
  value = null; reason = 'AGING_INPUT'; streams.forEach(s => send(s, false))
  await expect(row).toHaveAttribute('data-live-status', 'delayed')
  await expect(row.locator('.market-featured-change')).toHaveText('0.00(0.00%)')
  closesAt = '2026-11-13T00:00:00Z'; streams.forEach(s => send(s, false))
  await expect(row.locator('.market-featured-change')).toHaveCount(0)
  await expect(row.locator('[data-price-value]')).toHaveAttribute('data-price-value', '123.45')
  value = '125'; change = { absolute: '2', percent: '1.63' }; streams.forEach(s => send(s, false))
  await expect(row.locator('.market-featured-change')).toHaveText('+2.00(+1.63%)')
  basisDate = '2026-11-14'; value = null; streams.forEach(s => send(s, false))
  await expect(row.locator('.market-featured-change')).toHaveCount(0)
})

for (const scenario of [
  { key: 'binance:CLUSDT|USD', path: 'wti-spot', midnight: '2027-01-05T00:00:00Z' },
  { key: 'binance:AAPLUSDT|USD', path: 'demo-aapl-usdc', midnight: '2027-01-05T05:00:00Z' },
]) {
  test(`comparison clears at its local midnight without a new packet: ${scenario.key}`, async ({ page }) => {
    streamKey = scenario.key; change = { absolute: '5', percent: '4.22' }
    await page.clock.install({ time: new Date(Date.parse(scenario.midnight) - 2000) })
    await page.clock.pauseAt(new Date(Date.parse(scenario.midnight) - 2000))
    await page.goto(`/markets/${scenario.path}`)
    await expect(page.getByTestId('quote-change')).toHaveText('(+4.22%)')
    await page.clock.fastForward(3000)
    await expect(page.getByTestId('quote-change')).toBeEmpty()
    await expect(page.getByTestId('quote-price')).toContainText('123')
  })
}

test('initial display-only never invents change and a new subscription does not reuse old change', async ({ page }) => {
  change = { absolute: '5', percent: '4.22' }
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-change')).toHaveText('(+4.22%)')
  value = null; reason = 'STALE_INPUT'
  const at = new Date(Date.now() - 30000).toISOString()
  delayed = { state: 'delayed', usage: 'display_only', currency: 'USD', value: '120', asOf: at, expiresAt: new Date(Date.parse(at) + 300000).toISOString() }
  await page.reload()
  await expect(page.getByTestId('quote-price')).toContainText('$120.00')
  await expect(page.getByTestId('quote-change')).toBeEmpty()
})

for (const invalid of ['currency', 'malformed', 'policy']) {
  test(`delayed snapshot is removed for ${invalid} errors`, async ({ page }) => {
    change = { absolute: '5', percent: '4.22' }
    await page.goto('/markets/wti-spot')
    await expect(page.getByTestId('quote-change')).toHaveText('(+4.22%)')
    value = null; reason = 'INPUT_TIME_SKEW'; streams.forEach(s => send(s, false))
    await expect(page.getByTestId('quote-price')).toHaveAttribute('data-delayed-as-of', /\S/)
    if (invalid === 'currency') currencyOverride = 'KRW'
    if (invalid === 'malformed') value = 'NaN'
    if (invalid === 'policy') reason = 'SOURCE_POLICY_UNRESOLVED'
    streams.forEach(s => send(s, false))
    await expect(page.getByTestId('quote-price')).toHaveCount(0)
    await expect(page.getByTestId('quote-change')).toHaveCount(0)
  })
}


test('60-second aging preserves the complete snapshot and its original source time', async ({ page }) => {
  const now = new Date()
  sourceAt = new Date(now.getTime() - 59000).toISOString()
  change = { absolute: '-2.50', percent: '-1.99' }
  await page.clock.install({ time: new Date(now.getTime() - 1000) }); await page.clock.pauseAt(now)
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-change')).toHaveText('(-1.99%)')
  await page.clock.fastForward(2100)
  await expect(page.getByTestId('quote-price')).toHaveAttribute('data-delayed-as-of', sourceAt)
  await expect(page.getByTestId('quote-price')).toContainText('$123.45')
  await expect(page.getByTestId('quote-absolute')).toHaveText('-2.50')
  await expect(page.getByTestId('quote-change')).toHaveText('(-1.99%)')
})


function delayedBundle(currency: string, zero = false): DelayedReferenceDisplay {
  const at = new Date(Date.now() - 30000).toISOString()
  const kind = currency === 'KRW' ? 'regular_session_close_estimate' : 'utc_day_estimate'
  const close = '2026-11-12T06:30:00Z'
  return { state: 'delayed', usage: 'display_only', currency, value: '120', asOf: at,
    expiresAt: new Date(Date.parse(at) + 300000).toISOString(), unit: 'quoted_contract_unit', routeId: 'reference-route', methodVersion: 'book-midpoint-direct-fx-v1',
    change: { absolute: zero ? '0' : '-5', percent: zero ? '0' : '-4', baselineValue: zero ? '120' : '125', currentAsOf: at, comparison: kind, sessionDate: basisDate, closesAt: close },
    changeBasis: { kind, sessionDate: basisDate, closesAt: close, reason: null, captureMethod: 'historical_trade_close' } }
}

test('first delayed USD snapshot includes server change on entry and reload', async ({ page }) => {
    streamKey = 'binance:CLUSDT|USD'
    value = null; reason = 'INPUT_TIME_SKEW'; delayed = delayedBundle('USD')
    const path = '/markets/wti-spot'
    for (let entry = 0; entry < 2; entry++) {
      if (entry) await page.reload(); else await page.goto(path)
      await expect(page.getByTestId('quote-price')).toContainText('120')
      await expect(page.getByTestId('quote-absolute')).toHaveText('-5.00')
      await expect(page.getByTestId('quote-change')).toHaveText('(-4.00%)')
      await expect(page.getByTestId('quote-price')).toHaveAttribute('data-delayed-as-of', delayed.asOf)
    }
    value = '130'; delayed = null; change = { absolute: '5', percent: '4' }; streams.forEach(s => send(s, false))
    await expect(page.getByTestId('quote-price')).toContainText('130')
    await expect(page.getByTestId('quote-change')).toHaveText('(+4.00%)')
  })

test('home uses a new complete display bundle and clears an explicitly revoked comparison', async ({ page }) => {
  value = '130'; change = { absolute: '5', percent: '4' }
  await page.goto('/')
  const row = page.locator('[data-live-quote="wti-spot"]')
  await expect(row.locator('.market-featured-change')).toHaveText('+5.00(+4.00%)')
  value = null; reason = 'INPUT_TIME_SKEW'; delayed = delayedBundle('USD', true); streams.forEach(s => send(s, false))
  await expect(row.locator('[data-price-value]')).toHaveAttribute('data-price-value', '120')
  await expect(row.locator('.market-featured-change')).toHaveText('0.00(0.00%)')
  delayed.change = null; requiredFixture(delayed.changeBasis).reason = 'HISTORICAL_SOURCE_POLICY_UNRESOLVED'; streams.forEach(s => send(s, false))
  await expect(row.locator('.market-featured-change')).toHaveCount(0)
  await expect(row.locator('[data-price-value]')).toHaveAttribute('data-price-value', '120')
})
for (const mismatch of ['asOf', 'basis', 'invalid-number']) {
  test(`display change with ${mismatch} mismatch is not mixed with its price`, async ({ page }) => {
    value = null; reason = 'STALE_INPUT'; delayed = delayedBundle('USD')
    if (mismatch === 'asOf') requiredFixture(delayed.change).currentAsOf = new Date(Date.now() - 60000).toISOString()
    if (mismatch === 'basis') requiredFixture(delayed.change).sessionDate = '2026-11-01'
    if (mismatch === 'invalid-number') requiredFixture(delayed.change).percent = 'NaN'
    await page.goto('/markets/wti-spot')
    await expect(page.getByTestId('quote-price')).toContainText('120')
    await expect(page.getByTestId('quote-change')).toBeEmpty()
  })
}


test('USD detail chart follows the SSE price while preserving stored OHLC and volume', async ({ page }) => {
    const minute = Math.floor(Date.now() / 60_000) * 60_000
    const now = minute + 30_000
    rows = bars(now)
    await page.clock.install({ time: now - 1000 }); await page.clock.pauseAt(now)
    streamKey = 'binance:CLUSDT|USD'
    sourceAt = new Date(now - 500).toISOString(); value = '135'
    await page.goto('/markets/wti-spot')
    await page.clock.runFor(1000)
    const chart = page.locator('.candle-chart'), ohlc = chart.locator('.candle-legend b')
    await expect(ohlc.nth(3)).toHaveText('135.00')
    await expect(ohlc.nth(0)).toHaveText('120.00')
    await expect(chart).toHaveAttribute('data-volume', 'true')
    await expect(chart.locator('.candle-volume-note')).toContainText('거래량 12')
    const canvas = await chart.locator('canvas').first().elementHandle()
    value = '118'; sourceAt = new Date(now).toISOString(); streams.forEach(s => send(s, false))
    await expect(ohlc.nth(3)).toHaveText('118.00')
    await expect(ohlc.nth(1)).toHaveText('135.00')
    await expect(ohlc.nth(2)).toHaveText('118.00')
    value = '136'; streams.forEach(s => send(s, false, new Date(now + 500).toISOString()))
    await expect(page.getByTestId('quote-price')).toContainText('136.00')
    await expect(ohlc.nth(3)).toHaveText('136.00')
    await expect(ohlc.nth(1)).toHaveText('136.00')
    value = '117'; streams.forEach(s => send(s, false, new Date(now + 750).toISOString()))
    await expect(ohlc.nth(3)).toHaveText('117.00')
    await expect(ohlc.nth(2)).toHaveText('117.00')
    // An older persisted page must not overwrite the more recent SSE close.
    rows[rows.length - 1] = { ...requiredFixture(rows.at(-1)), lastSourceAt: sourceAt, lastObservedAt: new Date(now + 250).toISOString() }
    await page.clock.fastForward(5100)
    await expect(ohlc.nth(3)).toHaveText('117.00')
    // Conversely, a persisted sample with newer source time takes precedence.
    rows[rows.length - 1] = { ...requiredFixture(rows.at(-1)), close: '140', high: '140', lastSourceAt: new Date(now + 6000).toISOString() }
    await page.clock.fastForward(5100)
    await expect(ohlc.nth(3)).toHaveText('140.00')
    value = null; reason = 'INPUT_TIME_SKEW'; delayed = delayedBundle('USD'); delayed.value = '999'; streams.forEach(s => send(s, false))
    await expect(page.getByTestId('quote-price')).toContainText('999')
    await expect(ohlc.nth(3)).toHaveText('140.00')
    await page.clock.setSystemTime(minute + 120000)
    delayed = null; value = '127'; sourceAt = new Date(minute + 120000).toISOString(); streams.forEach(s => send(s, false))
    await expect(chart).toHaveAttribute('data-bars', '7')
    await expect(ohlc.nth(3)).toHaveText('127.00')
    expect(await requiredFixture(canvas).evaluate(el => el.isConnected)).toBe(true)
    value = null; reason = 'SOURCE_POLICY_UNRESOLVED'; streams.forEach(s => send(s, false))
    await expect(chart).toHaveAttribute('data-bars', '0')
  })

test('USD detail displays independent KRW quote in the same subscription and clears revoked conversion', async ({ page }) => {
  krwValue = '173456.78'
  await page.goto('/markets/wti-spot')
  await expect(page.getByTestId('quote-price')).toHaveText('$123.45')
  await expect(page.getByTestId('krw-equivalent')).toHaveText('173,457원')
  const batches = paths.filter(p => p.pathname.endsWith('/reference-prices'))
  expect(batches[0].searchParams.getAll('item')).toEqual(['binance:CLUSDT|USD', 'binance:CLUSDT|KRW'])
  expect(connections).toBe(1)
  krwValue = '175000'; streams.forEach(s => send(s, true))
  await expect(page.getByTestId('krw-equivalent')).toHaveText('175,000원')
  await expect(page.getByTestId('quote-price')).toHaveText('$123.45')
  krwValue = null; reason = 'SOURCE_POLICY_UNRESOLVED'; streams.forEach(s => send(s, true))
  await expect(page.getByTestId('krw-equivalent')).not.toContainText('175,000')
  await expect(page.getByTestId('quote-price')).toHaveText('$123.45')
  await page.goto('/markets/demo-sk-hynix')
  await expect(page.getByTestId('krw-equivalent')).toHaveCount(0)
})

test('legacy market SSE cannot overwrite a domestic market display or extend its chart', async ({ page }) => {
  const now = Date.now()
  await page.clock.install({ time: now })
  await mockDomesticStocks(page, () => ({ NAVER: { value: '209000', comparison: { baseline: '200000', percent: '4.50', absolute: '9000', source: 'provider' } } }))
  streamKey = 'binance:NAVERUSDT|KRW'
  await page.goto('/markets/demo-naver')
  const price = page.getByTestId('quote-price')
  await expect(price).toHaveText('209,000원')
  const ohlc = page.locator('.candle-chart .candle-legend b').nth(3)
  await expect(ohlc).toHaveText('123')
  value = '999'; sourceAt = new Date(now).toISOString(); streams.forEach(stream => send(stream, false))
  await page.clock.runFor(50)
  await expect(price).toHaveText('209,000원')
  await expect(page.getByTestId('quote-change')).toHaveText('(+4.50%)')
  await expect(ohlc).toHaveText('123')
})
