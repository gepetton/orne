import { expect, test } from './market-browser-fixture'
import type { Page } from '@playwright/test'

/**
 * Viewport demand on the tab-wide stream. An in-page model replaces the network: the socket sends
 * hello and a row for each added key; subscribe and unsubscribe messages and closes are recorded.
 */
type Change = { at: number; body: { addItems: string[]; removeItems: string[] } }
type Log = { opens: { at: number; items: string[] }[]; posts: Change[]; closes: string[]; rest: number; current: string[] }

async function install(page: Page, refusal?: { code: number; retryAfter: number }) {
  await page.addInitScript(({ refusal }) => {
    const log = { opens: [] as { at: number; items: string[] }[], posts: [] as unknown[], closes: [] as string[], rest: 0 }
    type Live = { id: string; items: Set<string>; socket: FakeSocket; seq: number; closed: boolean }
    let live: Live | undefined
    const row = (key: string) => {
      const [instrument, currency] = key.split('|')
      return { key, instrumentId: instrument, value: '101.5', currency, status: 'single_market', reasons: [], asOf: new Date(Date.now() - 500).toISOString(), change: { absolute: '1.0', percent: '1.0' }, changeBasis: { kind: 'utc_day_estimate' } }
    }
    const deliver = (socket: FakeSocket, frame: unknown) => queueMicrotask(() => {
      if (socket.readyState === 1) socket.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) }))
    })
    const send = (event: string, data: unknown) => {
      if (live && !live.closed) deliver(live.socket, { v: 1, type: event, seq: ++live.seq, data })
    }
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
    // The client restarts a stream that stays silent for 25 seconds.
    setInterval(() => send('heartbeat', {}), 5000)
    const Native = window.WebSocket
    class FakeSocket {
      readyState = 0
      binaryType = 'blob'
      onopen: ((event: Event) => void) | null = null
      onmessage: ((event: MessageEvent) => void) | null = null
      onclose: ((event: CloseEvent) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      private id = crypto.randomUUID().replace(/-/g, '').slice(0, 22)
      constructor(url: string) {
        if (!new URL(url).pathname.endsWith('/api/v1/ws')) return new Native(url) as unknown as FakeSocket
        log.opens.push({ at: Date.now(), items: [] })
        queueMicrotask(() => {
          this.readyState = 1
          this.onopen?.(new Event('open'))
          if (refusal) {
            deliver(this, { v: 1, type: 'error', code: 'STREAM_PEER_CONNECTION_LIMIT', retryAfter: refusal.retryAfter })
            queueMicrotask(() => this.finish(refusal.code))
            return
          }
          live = { id: this.id, items: new Set(), socket: this, seq: 0, closed: false }
          send('hello', { v: 1, id: this.id, limits: { items: 64, views: 8 } })
        })
      }
      send(text: string) {
        const message = JSON.parse(text) as { type: string; id: string; items?: string[] }
        const current = live
        if (!current || current.socket !== this || current.closed) return
        const items = message.items ?? []
        if (message.type === 'subscribe' || message.type === 'unsubscribe') {
          const add = message.type === 'subscribe'
          log.posts.push({ at: Date.now(), body: { addItems: add ? items : [], removeItems: add ? [] : items } })
          const opened = log.opens.at(-1)
          if (opened && !opened.items.length && add) opened.items = items
          const added = add ? items.filter(key => !current.items.has(key)) : []
          items.forEach(key => add ? current.items.add(key) : current.items.delete(key))
          deliver(this, { v: 1, type: 'ack', re: message.id, items: current.items.size, views: 0 })
          if (added.length) send('quotes', { v: 1, sentAt: new Date().toISOString(), items: added.map(key => ({ key, row: row(key) })) })
        }
      }
      close() {
        if (this.readyState >= 2) return
        if (live?.socket === this) { live.closed = true; log.closes.push(this.id) }
        queueMicrotask(() => this.finish(1000))
      }
      private finish(code: number) {
        if (this.readyState === 3) return
        this.readyState = 3
        this.onclose?.(new CloseEvent('close', { code }))
      }
    }
    Object.assign(window, { WebSocket: FakeSocket })
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const request = input instanceof Request ? input : null
      const url = new URL(request ? request.url : String(input), location.href)
      const path = url.pathname
      if (path === '/api/v1/site-status') return json({ maintenance: false, version: 0, updatedAt: null, capabilities: { unifiedStream: 1, streamSocket: 1 } })
      if (path.endsWith('/instruments/reference-prices')) {
        log.rest++
        return json({ items: url.searchParams.getAll('item').map(row) })
      }
      return original(input, init)
    }
    Object.assign(window, { streamLog: () => ({ ...log, current: live && !live.closed ? [...live.items].sort() : [] }) })
  }, { refusal })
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
  // Changes stay within the server's burst: a handful of messages, not one per card.
  expect(log.posts.length).toBeLessThanOrEqual(10)

  // Hiding the tab closes the socket, which frees the server slot.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await streamLog(page)).closes).toHaveLength(1)
})

test('a refused stream falls back to REST and waits for the refusal\'s retryAfter', async ({ page }) => {
  await install(page, { code: 4429, retryAfter: 3 })
  await page.goto('/')
  await expect.poll(async () => (await streamLog(page)).opens.length).toBe(1)
  // The display keeps working from the REST batch while the stream is refused.
  await expect(page.locator('#demo-nvda-usdc [data-live-quote]')).toHaveAttribute('data-live-status', 'single_market')
  expect((await streamLog(page)).rest).toBeGreaterThanOrEqual(1)
  await expect.poll(async () => (await streamLog(page)).opens.length, { timeout: 12_000 }).toBe(2)
  const [first, second] = (await streamLog(page)).opens
  expect((second?.at ?? 0) - (first?.at ?? 0)).toBeGreaterThanOrEqual(3000)
})
