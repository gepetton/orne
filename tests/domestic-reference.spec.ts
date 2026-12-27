// Domestic stocks on the reference feed: the four states of a `|KRW` row with `pricing`, and the switch that moves the screens onto it.
import { test, expect, type Page } from '@playwright/test'
import { controlDomesticKrwStream, domesticViewPacket, answerQuotesFromRest } from './domestic-stock-fixture'
import { api, fixture, product } from './personal-order-fixture'
import { quotePriceText } from './quote-price'

const key = 'binance:SAMSUNGUSDT|KRW', id = 'demo-smsn-usdc', oxr = 'usdt_usd_oxr_v1'
const iso = (ms: number) => new Date(ms).toISOString()
type Row = Record<string, unknown>
/** A row of section 1: `asOf` and its comparison with the 20:00 close before it. */
function comparison(asOf: number, percent = '0.67') {
  const close = { sessionDate: '2026-12-24', closesAt: '2026-12-24T11:00:00Z' }
  return { change: { absolute: '1216.9', percent, baselineValue: '181237', currentAsOf: iso(asOf), comparison: 'after_market_close_estimate', ...close },
    changeBasis: { kind: 'after_market_close_estimate', timeZone: 'Asia/Seoul', captureMethod: 'observed_book_midpoint', reason: null, ...close } }
}
const pricing = (method = oxr) => ({ method, fxSource: 'open_exchange_rates', fxPublishedAt: '2026-12-25T01:59:59Z', fxExpiresAt: '2026-12-25T03:59:59Z' })
const normal = (asOf: number, value = '182453.8', more: Row = {}): Row =>
  ({ value, currency: 'KRW', status: 'single_market', reasons: [], asOf: iso(asOf), pricing: pricing(), ...comparison(asOf), display: null, lastDisplay: null, ...more })
const empty: Row = { value: null, status: 'unavailable', reasons: ['USD_KRW_UNAVAILABLE'], asOf: null, change: null }
const delayed = (asOf: number, value = '182453.8') => normal(asOf, value, { ...empty, display: { state: 'delayed', usage: 'display_only', value, currency: 'KRW', asOf: iso(asOf), expiresAt: iso(asOf + 300_000),
  unit: 'quoted_contract_unit', routeId: 'r', methodVersion: 'book-midpoint-usdt-usd-oxr-v1', ...comparison(asOf) } })
const last = (asOf: number, value = '182453.8', more: Row = {}) => normal(asOf, value, { ...empty, lastDisplay: { value, currency: 'KRW', asOf: iso(asOf), fxPublishedAt: '2026-12-25T01:59:59Z', usage: 'display_only', ...comparison(asOf), ...more } })
const none = (asOf: number) => normal(asOf, '1', { ...empty, reasons: ['USD_KRW_REVOKED'] })
const upbit = (asOf: number, value: string, more: Row = {}): Row => {
  const row = normal(asOf, value, more)
  delete row.pricing; delete row.lastDisplay
  return row
}

test('a row reads as one of four states by its fields, never by its reasons', async ({ page }) => {
  await controlDomesticKrwStream(page)
  await page.goto('/')
  const now = Date.now()
  const rows: Record<string, Row> = {
    normal: normal(now - 1000), degraded: normal(now - 1000, '182453.8', { status: 'degraded' }), unknown: normal(now - 1000, '182453.8', { pricing: pricing('later_v2') }),
    delayed: delayed(now - 100_000), late: delayed(now - 400_000), last: last(now - 3_600_000), lastAlone: last(now - 3_600_000, '182453.8', { change: null }), none: none(now),
    earlier: upbit(now - 1000, '184000'), earlierLast: upbit(now, '1', { ...last(now - 1000), pricing: undefined }),
  }
  const read = await page.evaluate(async rows => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { referenceQuote, marketBinding } = await load('/src/lib/market/api.ts'), { orderReferencePrice } = await load('/src/lib/trading/order-reference.ts')
    return Object.fromEntries(Object.entries(rows).map(([name, row]) => {
      const q = referenceQuote(marketBinding('demo-smsn-usdc'), row)
      return [name, [q.value, q.percent, q.status, q.lastValue ?? false, orderReferencePrice(q, 'KRW'), q.source]]
    }))
  }, rows)
  const source = 'Binance 선물 · USDT/USD · Open Exchange Rates', value = '182453.8'
  expect(read).toEqual({
    normal: [value, '0.67', 'single_market', false, value, source], degraded: [value, '0.67', 'degraded', false, value, source], unknown: [value, '0.67', 'single_market', false, value, 'Binance 선물'],
    delayed: [value, '0.67', 'delayed', false, null, source], late: [value, '0.67', 'delayed', true, null, source],
    last: [value, '0.67', 'delayed', true, null, source], lastAlone: [value, null, 'delayed', true, null, source], none: [null, null, 'unavailable', false, null, source],
    earlier: ['184000', '0.67', 'single_market', false, '184000', 'Binance USD-M Futures · Upbit'], earlierLast: [null, null, 'unavailable', false, null, 'Binance USD-M Futures · Upbit'],
  })
})

test('KODEX 200 and the won beside a dollar price name the rate the row was made with', async ({ page }) => {
  await controlDomesticKrwStream(page)
  await page.goto('/')
  const now = Date.now()
  const read = await page.evaluate(async rows => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { referenceQuote, marketBinding } = await load('/src/lib/market/api.ts')
    return ['kodex-200', 'demo-nvda-usdc'].map(id => rows.map(row => {
      const q = referenceQuote({ ...marketBinding(id), currency: 'KRW' }, row)
      return [q.value, q.source, q.notices.at(-1)]
    }))
  }, [normal(now - 1000), last(now - 3_600_000), upbit(now - 1000, '184000')])
  const published = ['182453.8', 'Binance 선물 · USDT/USD · Open Exchange Rates', 'USDT/USD 호가와 Open Exchange Rates 달러 환율로 환산한 계약 단위 참고가격입니다.']
  const rows = [published, published, ['184000', 'Binance USD-M Futures · Upbit', 'Upbit USDT/KRW 호가로 환산한 계약 단위 참고가격입니다.']]
  expect(read).toEqual([rows, rows])
})

test('a row the server could not read keeps the price before it, which ages as usual', async ({ page }) => {
  await controlDomesticKrwStream(page)
  await page.goto('/')
  const now = Date.now(), reason = 'CONVERSION_ROUTE_UNAVAILABLE'
  const failed = upbit(now, '1', { ...empty, reasons: [reason] })
  const cases: Record<string, [Row | null, Row]> = {
    fresh: [normal(now - 1000), failed], late: [normal(now - 299_000), failed], old: [normal(now - 301_000), failed], last: [last(now - 3_600_000), failed],
    first: [null, failed], withdrawn: [none(now), failed], earlier: [upbit(now - 1000, '184000'), failed],
    otherReason: [normal(now - 1000), { ...failed, reasons: ['STALE_INPUT'] }], twoReasons: [normal(now - 1000), { ...failed, reasons: [reason, 'STALE_INPUT'] }],
    withPricing: [normal(now - 1000), { ...failed, pricing: pricing() }],
  }
  const read = await page.evaluate(async ({ cases, now }) => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { referenceQuote, marketBinding, keptOnFailure } = await load('/src/lib/market/api.ts')
    Date.now = () => now
    const quote = (row: unknown) => referenceQuote(marketBinding('demo-smsn-usdc'), row)
    return Object.fromEntries(Object.entries(cases).map(([name, [before, next]]) => {
      const once = keptOnFailure(before ? quote(before) : undefined, quote(next)), q = keptOnFailure(once, quote(next))
      return [name, [q.value, q.percent, q.status, q.lastValue ?? false, q.asOf]]
    }))
  }, { cases, now })
  const value = '182453.8', gone = [null, null, 'unavailable', false, null]
  expect(read).toEqual({
    fresh: [value, '0.67', 'delayed', false, iso(now - 1000)], late: [value, '0.67', 'delayed', false, iso(now - 299_000)],
    old: [value, '0.67', 'delayed', true, iso(now - 301_000)], last: [value, '0.67', 'delayed', true, iso(now - 3_600_000)],
    first: gone, withdrawn: gone, earlier: gone, otherReason: gone, twoReasons: gone, withPricing: gone,
  })
})

test('the limit price is filled from a normal or delayed row only, and a holding keeps the last price received', async ({ page }) => {
  const f = await fixture(page, { fill: 'full' })
  const samsung = { marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', currency: 'KRW', unit: 'contract' }
  let row = (now: number): Row => normal(now, '103000')
  await page.route('**/instruments/reference-prices?**', route => route.fulfill({ json: { items: [{ key, ...row(Date.now()) }] } }))
  await page.route(`${api}/me/personal-account/products?*`, route => route.fulfill({ json: { items: [{ ...product, ...samsung, priceTick: '1' }], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/valuation?*`, route => route.fulfill({ json: { items: [{ productId: product.id, status: 'available', reason: null, evidence: null,
    position: { ...samsung, quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '100000', cost: '200000', unallocatedBuyFee: '0' },
    value: { netProceeds: '190000', unrealizedNet: '-10000', netReturnPercent: '-5' },
    reporting: { status: 'available', rate: '1', netProceedsKrw: '190000', unrealizedNetKrw: '-10000', assetPnlKrw: null, fxPnlKrw: null, history: { remainingBasisKrw: '200000' } } }], nextCursor: null } }))
  await page.goto('/practice')
  const form = page.getByRole('form', { name: '개인 모의매매 주문' }), price = form.getByLabel('주문 가격 (원)'), holding = page.locator('[aria-label="보유 수익률"] li')
  await expect(holding).toContainText('206,000원')
  const fill = async (next: typeof row, worth: string) => {
    row = next
    await form.getByRole('button', { name: '시장가', exact: true }).click()
    f.stream.sendQuotes([{ key, ...next(Date.now()) }])
    await expect(holding).toContainText(worth)
    await page.waitForTimeout(200)
    await form.getByRole('button', { name: '지정가', exact: true }).click()
    return price.inputValue()
  }
  expect(await fill(now => normal(now, '104000'), '208,000원')).toBe('104000')
  expect(await fill(now => delayed(now - 90_000, '105000'), '210,000원')).toBe('105000')
  expect(await fill(now => last(now - 90_000, '106000'), '212,000원')).toBe('105000')
  expect(await fill(none, '212,000원')).toBe('105000')
  // Another conversion with no price of its own: the earlier one's price is not carried over, the server's value stands.
  expect(await fill(now => upbit(now, '1', { ...empty, reasons: ['STALE_INPUT'] }), '190,000원')).toBe('105000')
})

type Switch = { open: boolean; rows: (now: number) => Row }
async function screens(page: Page, state: Switch) {
  const asked: string[] = [], charts: URL[] = []
  let method: string | null = oxr
  await page.route('https://api.orne.test/**', route => route.fulfill({ json: { items: [], status: 'unavailable', reasons: [], value: null, nextBefore: null } }))
  answerQuotesFromRest(page)
  const now = () => page.evaluate(() => Date.now())
  const stream = await controlDomesticKrwStream(page, async view => {
    const at = await now().catch(() => null)
    if (at !== null && stream.views().includes(view)) await stream.sendView(view, 'snapshot', domesticViewPacket(view, 'snapshot', at, { SAMSUNG: { value: '100000' } }, { 'hyperliquid:xyz:SMSN': [[Math.floor(at / 60_000) * 60, 100000, 100000, 100000, 100000]] }))
  })
  await page.route(url => url.pathname === '/api/v1/site-status', route => route.fulfill({ json: {
    capabilities: { unifiedStream: 1, streamSocket: 1, domesticReference: 1 }, features: { 'domestic-reference': state.open } } }))
  await page.route('**/instruments/reference-prices?**', async route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item'), at = await now()
    asked.push(...keys)
    return route.fulfill({ json: { items: keys.map(item => ({ key: item, ...(item === key ? state.rows(at) : item.endsWith('|KRW') ? normal(at) : { value: '1', currency: 'USD', status: 'single_market', reasons: [], asOf: iso(at) }) })) } })
  })
  await page.route('**/reference-bars?**', async route => {
    const url = new URL(route.request().url()), at = await now(), minute = Math.floor(at / 60_000) * 60_000
    if (url.pathname.includes('SAMSUNGUSDT')) charts.push(url)
    const close = method ? '182000' : '184000'
    return route.fulfill({ json: { status: 'available', reasons: [], barType: 'sampled_converted_reference', nextBefore: null, ...(method && { pricing: { method } }),
      items: (method ? [3, 2, 1] : [2, 1]).map(ago => ({ openTime: iso(minute - ago * 60_000), open: close, high: close, low: close, close, firstSourceAt: iso(minute - ago * 60_000), lastSourceAt: iso(minute - ago * 60_000 + 1) })) } })
  })
  return { stream, asked, charts, now, setMethod: (next: string | null) => { method = next } }
}

test('a closed or unknown switch keeps the domestic feed and asks nothing of the reference feed', async ({ page }) => {
  const f = await screens(page, { open: false, rows: now => normal(now) })
  await page.goto('/')
  const card = page.locator(`[data-live-quote="${id}"]`).first()
  await expect(card.locator('[data-price-value]')).toHaveAttribute('data-price-value', '100000')
  await page.waitForTimeout(500)
  expect(f.stream.requests()).toEqual([''])
  expect(f.asked.filter(item => item === key)).toEqual([])
})

test('the open switch moves list, detail and chart to the reference feed and back while the page stays open', async ({ page }) => {
  await page.clock.install({ time: Date.parse('2026-12-25T02:30:00Z') })
  const state: Switch = { open: false, rows: now => normal(now - 500) }
  const f = await screens(page, state)
  await page.goto(`/markets/${id}`)
  const price = page.getByTestId('quote-price'), pair = page.locator('.detail-pair'), chart = page.getByRole('region', { name: '캔들 차트' })
  await expect.poll(() => quotePriceText(price)).toBe('100,000원')
  await expect(pair).toHaveText('SMSN/USDC')
  expect(f.charts).toHaveLength(0)

  // Open, but the reference feed has no price yet: the page stays as it is.
  state.open = true; state.rows = none
  await page.clock.fastForward(61_000)
  await expect.poll(() => f.asked).toContain(key)
  await page.clock.runFor(500)
  await expect.poll(() => quotePriceText(price)).toBe('100,000원')
  await expect(pair).toHaveText('SMSN/USDC')
  f.stream.sendQuotes([{ key, ...normal(await f.now()) }])
  await expect.poll(() => quotePriceText(price)).toBe('182,454원')
  await expect(pair).toHaveText('SAMSUNG/USDT')
  await expect(page.getByTestId('quote-change')).toHaveText('(+0.67%)')
  await expect(chart.locator('.candle-legend b').last()).toHaveText('182,454')
  await expect(chart).toHaveAttribute('data-bars', '4')
  await expect.poll(async () => { await page.clock.runFor(100); return f.stream.views() }).toEqual([])

  // The conversion goes back: the live price does not extend bars of the other one, the chart is read again.
  const reads = f.charts.length
  f.setMethod(null)
  f.stream.sendQuotes([{ key, ...upbit(await f.now(), '184500') }])
  await expect.poll(() => quotePriceText(price)).toBe('184,500원')
  await expect.poll(() => f.charts.length).toBeGreaterThan(reads)
  expect(f.charts[reads]?.searchParams.has('after')).toBe(false)
  await expect(chart).toHaveAttribute('data-bars', '3')
  f.stream.sendQuotes([{ key, ...upbit(await f.now(), '184600') }])
  await expect(chart.locator('.candle-legend b').last()).toHaveText('184,600')

  state.open = false
  await page.clock.fastForward(61_000)
  await expect.poll(async () => { await page.clock.runFor(100); return quotePriceText(price) }).toBe('100,000원')
  await expect(pair).toHaveText('SMSN/USDC')
})

test('a price with pricing keeps its change over midnight, stays through an outage and leaves only when withdrawn', async ({ page }) => {
  await page.clock.install({ time: Date.parse('2026-12-25T14:59:40Z') })
  const state: Switch = { open: true, rows: now => normal(now) }
  const f = await screens(page, state)
  await page.goto('/')
  const card = page.locator(`[data-live-quote="${id}"]`).first(), value = card.locator('[data-price-value]')
  await expect(value).toHaveAttribute('data-price-value', '182454')
  await page.clock.fastForward(30_000)
  await page.clock.runFor(1500)
  await expect(card).toContainText('+0.67%')
  // The socket drops and the batch read fails for longer than any lifetime.
  await page.route('**/instruments/reference-prices?**', route => route.fulfill({ status: 503, json: {} }))
  await f.stream.close()
  for (let i = 0; i < 4; i++) { await page.clock.fastForward(100_000); await page.clock.runFor(1500) }
  await expect(card).toHaveAttribute('data-live-status', 'delayed')
  await expect(value).toHaveAttribute('data-price-value', '182454')
  await expect(card).toContainText('+0.67%')
  await expect.poll(async () => { await page.clock.runFor(2000); return f.stream.views().length + f.stream.connections() }).toBeGreaterThan(1)
  f.stream.sendQuotes([{ key, ...none(await f.now()) }])
  await expect(value).toHaveCount(0)
})
