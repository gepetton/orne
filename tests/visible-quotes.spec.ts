import { expect, test } from './market-browser-fixture'
import type { Page } from '@playwright/test'

/**
 * Viewport demand on the tab-wide stream. An in-page model replaces the network: the stream sends
 * hello and a row for each added key; subscription changes and closes are recorded.
 */
type Log = { opens: { at: number; items: string[] }[]; posts: { at: number; body: { addItems: string[]; removeItems: string[] } }[]; closes: string[]; rest: number; current: string[] }

async function install(page: Page, streamStatus = 200, retryAfter = '15') {
  await page.addInitScript(({ streamStatus, retryAfter }) => {
    const encoder = new TextEncoder()
    const log = { opens: [] as { at: number; items: string[] }[], posts: [] as unknown[], closes: [] as string[], rest: 0 }
    let live: { id: string; items: Set<string>; controller: ReadableStreamDefaultController<Uint8Array>; closed: boolean } | undefined
    const row = (key: string) => {
      const [instrument, currency] = key.split('|')
      return { key, instrumentId: instrument, value: '101.5', currency, status: 'single_market', reasons: [], asOf: new Date(Date.now() - 500).toISOString(), change: { absolute: '1.0', percent: '1.0' }, changeBasis: { kind: 'utc_day_estimate' } }
    }
    const send = (event: string, data: unknown) => {
      if (live && !live.closed) live.controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
    }
    const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } })
    // The client restarts a stream that stays silent for 25 seconds.
    setInterval(() => send('heartbeat', {}), 5000)
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const request = input instanceof Request ? input : null
      const url = new URL(request ? request.url : String(input), location.href)
      const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
      const path = url.pathname
      if (path === '/api/v1/site-status') return json({ maintenance: false, version: 0, updatedAt: null, capabilities: { unifiedStream: 1 } })
      if (path.endsWith('/instruments/reference-prices')) {
        log.rest++
        return json({ items: url.searchParams.getAll('item').map(row) })
      }
      if (path === '/api/v1/stream' && method === 'GET') {
        const items = url.searchParams.getAll('item')
        log.opens.push({ at: Date.now(), items })
        if (streamStatus !== 200) return json({ code: 'STREAM_PEER_CONNECTION_LIMIT' }, streamStatus, { 'Retry-After': retryAfter })
        const id = crypto.randomUUID().replace(/-/g, '').slice(0, 22)
        const signal = init?.signal ?? request?.signal
        const body = new ReadableStream<Uint8Array>({
          start(controller) { live = { id, items: new Set(items), controller, closed: false } },
          cancel() { if (live?.id === id) live.closed = true },
        })
        signal?.addEventListener('abort', () => { if (live?.id === id) live.closed = true })
        queueMicrotask(() => {
          send('hello', { v: 1, id, limits: { items: 64, views: 8 } })
          if (items.length) send('quotes', { v: 1, sentAt: new Date().toISOString(), items: items.map(key => ({ key, row: row(key) })) })
        })
        return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
      }
      const change = /^\/api\/v1\/stream\/([^/]+)\/(subscriptions|close)$/.exec(path)
      if (change && method === 'POST') {
        if (change[2] === 'close') { log.closes.push(change[1] ?? ''); return new Response(null, { status: 204 }) }
        const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { addItems: string[]; removeItems: string[] }
        log.posts.push({ at: Date.now(), body })
        if (!live || live.id !== change[1] || live.closed) return json({ code: 'STREAM_NOT_FOUND' }, 404)
        body.removeItems.forEach(key => live?.items.delete(key))
        body.addItems.forEach(key => live?.items.add(key))
        queueMicrotask(() => { if (body.addItems.length) send('quotes', { v: 1, sentAt: new Date().toISOString(), items: body.addItems.map(key => ({ key, row: row(key) })) }) })
        return json({ items: live.items.size, views: 0 })
      }
      return original(input, init)
    }
    Object.assign(window, { streamLog: () => ({ ...log, current: live && !live.closed ? [...live.items].sort() : [] }) })
  }, { streamStatus, retryAfter })
  await page.route(/\/src\/main\.tsx(?:\?|$)/, route => route.fulfill({
    contentType: 'application/javascript',
    body: "import '/tests/visible-quotes.fixture.tsx'",
  }))
}

const streamLog = (page: Page) => page.evaluate(() => (window as unknown as { streamLog: () => Log }).streamLog())
const key = (symbol: string) => `binance:${symbol}USDT|USD`
const order = key('XRP')
const detail = key('ETH')

test.use({ viewport: { width: 1000, height: 800 } })

test('list quotes follow the viewport while order and detail keys stay', async ({ page }) => {
  await install(page)
  await page.goto('/')
  // Two 600px cards are within the viewport and its 200px margin; order and detail are pinned.
  await expect.poll(async () => (await streamLog(page)).current).toEqual([key('AAPL'), detail, key('NVDA'), order].sort())
  expect((await streamLog(page)).opens).toHaveLength(1)
  await expect(page.locator('#demo-nvda-usdc [data-live-quote]')).toHaveAttribute('data-live-status', 'single_market')

  // Scroll to the fifth and sixth cards: they join at once, the first two leave after the grace.
  await page.evaluate(() => window.scrollTo(0, 2500))
  await expect.poll(async () => (await streamLog(page)).current, { timeout: 3000 })
    .toEqual(expect.arrayContaining([key('AMZN'), key('SOXL'), key('AAPL'), key('NVDA')]))
  const joined = Date.now()
  await expect.poll(async () => (await streamLog(page)).current, { timeout: 15_000 })
    .toEqual([key('AMZN'), detail, key('SOXL'), order].sort())
  expect(Date.now() - joined).toBeGreaterThanOrEqual(6000)
  await expect(page.locator('#demo-soxl-usd [data-live-quote]')).toHaveAttribute('data-live-status', 'single_market')

  // Past the ETH and XRP cards and beyond: their list cards leave, the order and detail keys stay.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(async () => (await streamLog(page)).current, { timeout: 15_000 })
    .toEqual([detail, order, key('XAU')].sort())
  const log = await streamLog(page)
  for (const post of log.posts) expect(post.body.removeItems).not.toEqual(expect.arrayContaining([order]))
  for (const post of log.posts) expect(post.body.removeItems).not.toEqual(expect.arrayContaining([detail]))
  expect(log.opens).toHaveLength(1)
  await expect(page.locator('[data-pinned="order"]')).toHaveText('101.5')
  await expect(page.locator('[data-pinned="detail"]')).toHaveText('101.5')
  // Changes stay within the server's burst: a handful of POSTs, not one per card.
  expect(log.posts.length).toBeLessThanOrEqual(8)

  // Hiding the tab ends the connection and tells the server to free the slot.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await streamLog(page)).closes).toHaveLength(1)
})

test('a refused stream falls back to REST and waits for Retry-After', async ({ page }) => {
  await install(page, 429, '3')
  await page.goto('/')
  await expect.poll(async () => (await streamLog(page)).opens.length).toBe(1)
  // The display keeps working from the REST batch while the stream is refused.
  await expect(page.locator('#demo-nvda-usdc [data-live-quote]')).toHaveAttribute('data-live-status', 'single_market')
  expect((await streamLog(page)).rest).toBeGreaterThanOrEqual(1)
  await expect.poll(async () => (await streamLog(page)).opens.length, { timeout: 12_000 }).toBe(2)
  const [first, second] = (await streamLog(page)).opens
  expect((second?.at ?? 0) - (first?.at ?? 0)).toBeGreaterThanOrEqual(3000)
})
