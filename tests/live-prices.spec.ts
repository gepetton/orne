import { test, expect } from '@playwright/test'
import { arenaContest, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'
import { answerQuotesFromRest, mockDomesticStocks, mockDomesticStockStream } from './domestic-stock-fixture'
import { api, fixture, product } from './personal-order-fixture'

// Quotes come from the REST fallback here, so each read answers with the price of the moment.
const prices = (value: () => string) => ({ url: '**/instruments/reference-prices?**', answer: (url: string) => ({ items: new URL(url).searchParams.getAll('item').map(key => ({
  key, currency: key.split('|')[1], value: key.endsWith('|KRW') ? String(Number(value()) * 1400) : value(), status: 'single_market', reasons: [], asOf: new Date().toISOString() })) }) })
const tsla = { marketId: 'binance-tsla', instrumentId: 'binance:TSLAUSDT', currency: 'USD', unit: 'contract' }

for (const width of [390, 1440]) test(`practice values a dollar holding at the price on screen, and a poll with the same quantity changes nothing (${width}px)`, async ({ page }) => {
  await fixture(page, { fill: 'full' })
  const quote = prices(() => '100')
  await page.route(quote.url, route => route.fulfill({ json: quote.answer(route.request().url()) }))
  let reads = 0
  await page.route(`${api}/me/personal-account/products?*`, route => route.fulfill({ json: { items: [{ ...product, ...tsla, id: 'tsla' }], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/valuation?*`, route => {
    reads++
    // The sell estimate and its rate move at every read; the quantity and the cost do not.
    return route.fulfill({ json: { items: [{ productId: 'tsla', sellOnlyProduct: { ...product, ...tsla, id: 'tsla' }, status: 'available', reason: null, evidence: null,
      position: { ...tsla, quantity: '2', availableQuantity: '1', reservedQuantity: '1', averageEntryPrice: '90', cost: '180', unallocatedBuyFee: '0' },
      value: { netProceeds: String(190 + reads), unrealizedNet: String(10 + reads), netReturnPercent: '5' },
      reporting: { status: 'available', rate: String(1390 + reads), netProceedsKrw: String(260000 + reads), unrealizedNetKrw: '0', assetPnlKrw: null, fxPnlKrw: null, history: { remainingBasisKrw: '250000' } } }], nextCursor: null } })
  })
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/practice')
  const row = page.locator(width === 390 ? '.mobile-holdings li' : '[aria-label="보유 수익률"] li')
  const total = width === 390 ? page.locator('.mobile-account-card') : page.getByRole('region', { name: '내 계좌' })
  // The phone puts won first; beside the chart a dollar holding stays in dollars.
  if (width === 390) await expect(row).toContainText('280,000원')
  await expect(row).toContainText('$200.00')
  await expect(row).toContainText('+$20.00')
  await expect(row).toContainText(width === 390 ? '현재가 $100.00' : '$90.00')
  await expect(row).toContainText(width === 390 ? '2주 · 예약 1주 · 매도 가능 1주 (매도 전용)' : '2주, 평균')
  await expect(total).toContainText('280,000원')
  await expect(total).toContainText('+30,000원')
  // Nothing is wider than the screen or its list.
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.mobile-holdings, .terminal-market')].every(element => element.scrollWidth <= element.clientWidth))).toBe(true)
  const texts = async () => [await row.innerText(), await total.innerText()]
  const before = await texts(), first = reads
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    for (const element of document.querySelectorAll('.mobile-holding-value, [aria-label="보유 수익률"] li, .mobile-account-value, [aria-label="내 계좌"] p'))
      new MutationObserver(() => seen.push(element.textContent ?? '')).observe(element, { childList: true, subtree: true, characterData: true })
  })
  await expect.poll(() => reads, { timeout: 20000 }).toBeGreaterThan(first)
  await page.waitForTimeout(300)
  expect(await texts()).toEqual(before)
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
})

for (const width of [390, 1440]) test(`practice says holdings are left out only beside the server total, which also stands when the holdings cannot be read (${width}px)`, async ({ page }) => {
  await fixture(page, { fill: 'full' })
  const quote = prices(() => '100')
  await page.route(quote.url, route => route.fulfill({ json: quote.answer(route.request().url()) }))
  let failed = false
  await page.route(`${api}/me/personal-account/products?*`, route => route.fulfill({ json: { items: [{ ...product, ...tsla, id: 'tsla' }], nextCursor: null } }))
  // The server could not price the holding; the screen can.
  await page.route(`${api}/me/personal-account/valuation-summary`, route => route.fulfill({ json: { evaluatedAt: new Date().toISOString(), currency: 'KRW', positionCount: 2, status: 'partial', netProceedsKrw: '111000', unrealizedNetKrw: '1000', netReturnPercent: '0.9' } }))
  await page.route(`${api}/me/personal-account/valuation?*`, route => failed ? route.fulfill({ status: 503, json: { code: 'TEMPORARY_FAILURE' } }) : route.fulfill({ json: { items: [{ productId: 'tsla', status: 'unavailable', reason: 'CURRENT_VALUATION_UNAVAILABLE', evidence: null,
    position: { ...tsla, quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '90', cost: '180', unallocatedBuyFee: '0' }, value: null,
    reporting: { status: 'unavailable', rate: '1400', netProceedsKrw: null, unrealizedNetKrw: null, assetPnlKrw: null, fxPnlKrw: null, history: { remainingBasisKrw: '250000' } } }], nextCursor: null } }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/practice')
  const total = page.locator(width === 390 ? '.mobile-account-card' : '[aria-label="내 계좌"]')
  const note = total.getByText('일부 종목은 시세를 확인하지 못해 빠져 있어요.')
  await expect(total).toContainText('280,000원')
  await expect(note).toHaveCount(0)
  failed = true
  // Coming back to the tab rereads the holdings.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(total).toContainText('111,000원')
  await expect(note).toBeVisible()
  await expect(page.locator(width === 390 ? '.mobile-holdings li' : '[aria-label="보유 수익률"] li:has(strong)')).toHaveCount(1)
})

for (const width of [390, 1440]) test(`Arena values holdings the same way and adds the cash (${width}px)`, async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const quote = prices(() => '100')
  await page.route(quote.url, route => route.fulfill({ json: quote.answer(route.request().url()) }))
  const path = `**/me/competitions/${contestId}`
  await page.route(`**/api/v1/competitions/${contestId}`, route => route.fulfill({ json: arenaContest }))
  await page.route(`${path}/spot-products*`, route => route.fulfill({ json: { items: [{ ...arenaProduct, ...tsla, code: 'TSLAUSDT', assetId: 'tsla' }], nextCursor: null } }))
  await page.route(`${path}/spot-positions?*`, route => route.fulfill({ json: { items: [{ ...tsla, code: 'TSLAUSDT', productRuleId: arenaProduct.id, quantity: '2', reservedQuantity: '1', availableQuantity: '1' }], nextCursor: null } }))
  await page.route(`${path}/spot-executions*`, route => route.fulfill({ json: { items: [{ id: 'e1', sequence: 1, productRuleId: arenaProduct.id, currency: 'USD', side: 'buy', quantity: '2', cashAmount: '180', grossAmount: '178', executedAt: '2026-11-02T00:00:00Z' }], nextCursor: null } }))
  await page.route(`${path}/net-liquidation`, route => route.fulfill({ json: { competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW', evaluatedAt: new Date().toISOString(),
    valuation: { status: 'available', reason: null, equityKrw: '1111', exits: [{ ruleId: arenaProduct.id, marketId: tsla.marketId, currency: 'USD', quantity: '2', exitPrice: '99', exitFee: '1', netProceeds: '197', kind: 'spot', exitSide: 'sell' }],
      currencies: [{ currency: 'KRW', cashBeforeExits: '99000000', fxRate: '1', fxFeeRate: '0', fxExpiresAt: null }, { currency: 'USD', cashBeforeExits: '10', fxRate: '1300', fxFeeRate: '0', fxExpiresAt: null }] } } }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/arena/trade?contest=${contestId}`)
  const row = page.locator(width === 390 ? '.mobile-holdings li' : '[aria-label="보유 수익률"] li')
  // The market's won quote says 1,400; the row and the total use the 1,300 the server ranks with.
  if (width === 390) await expect(row).toContainText('260,000원')
  for (const text of ['$200.00', '+$20.00', ...(width === 390 ? ['현재가 $100.00', '예약 1', '매도 가능 1'] : ['$89.00'])]) await expect(row).toContainText(text)
  // Nothing is wider than the screen or its list.
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.mobile-holdings, .terminal-market')].every(element => element.scrollWidth <= element.clientWidth))).toBe(true)
  // 99,000,000 + $10 × 1,300 + 260,000.
  await expect(page.locator(width === 390 ? '.mobile-account-card' : '[aria-label="내 계좌"]')).toContainText('99,273,000원')
})

for (const width of [390, 1440]) test(`a domestic stock is worth the price orders fill at, the same in practice and Arena, not its display price (${width}px)`, async ({ page, context }) => {
  // Orders fill at 103,000; the list, the large price and the chart show 100,000.
  const display = () => ({ SAMSUNG: { value: '100000' } })
  const quote = { url: '**/instruments/reference-prices?**', answer: (url: string) => ({ items: new URL(url).searchParams.getAll('item').map(key => ({
    key, currency: key.split('|')[1], value: '103000', status: 'single_market', reasons: [], asOf: new Date().toISOString() })) }) }
  const samsung = { marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', currency: 'KRW', unit: 'contract' }
  const rowOf = (target: typeof page) => target.locator(width === 390 ? '.mobile-holdings li' : '[aria-label="보유 수익률"] li')
  const prepare = async (target: typeof page) => {
    await target.route(quote.url, route => route.fulfill({ json: quote.answer(route.request().url()) }))
    await mockDomesticStocks(target, display)
    await mockDomesticStockStream(target, display)
    await target.setViewportSize({ width, height: 900 })
  }
  const amounts = ['206,000원', '+6,000원', '+3.00%', ...(width === 390 ? ['103,000원'] : [])]

  await fixture(page, { fill: 'full' })
  await prepare(page)
  await page.route(`${api}/me/personal-account/products?*`, route => route.fulfill({ json: { items: [{ ...product, ...samsung }], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/valuation?*`, route => route.fulfill({ json: { items: [{ productId: product.id, status: 'available', reason: null, evidence: null,
    position: { ...samsung, quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '100000', cost: '200000', unallocatedBuyFee: '0' },
    value: { netProceeds: '205000', unrealizedNet: '5000', netReturnPercent: '2.5' },
    reporting: { status: 'available', rate: '1', netProceedsKrw: '205000', unrealizedNetKrw: '5000', assetPnlKrw: null, fxPnlKrw: null, history: { remainingBasisKrw: '200000' } } }], nextCursor: null } }))
  await page.goto('/practice')
  for (const text of amounts) await expect(rowOf(page)).toContainText(text)

  const arena = await context.newPage()
  await arenaSession(arena); await arenaFixture(arena, { joined: true })
  answerQuotesFromRest(arena)
  await prepare(arena)
  const path = `**/me/competitions/${contestId}`
  await arena.route(`**/api/v1/competitions/${contestId}`, route => route.fulfill({ json: arenaContest }))
  await arena.route(`${path}/spot-products*`, route => route.fulfill({ json: { items: [{ ...arenaProduct, ...samsung }], nextCursor: null } }))
  await arena.route(`${path}/spot-positions?*`, route => route.fulfill({ json: { items: [{ ...samsung, code: 'SAMSUNGUSDT', productRuleId: arenaProduct.id, quantity: '2', reservedQuantity: '0', availableQuantity: '2' }], nextCursor: null } }))
  await arena.route(`${path}/spot-executions*`, route => route.fulfill({ json: { items: [{ id: 'e1', sequence: 1, productRuleId: arenaProduct.id, currency: 'KRW', side: 'buy', quantity: '2', cashAmount: '200000', grossAmount: '200000', executedAt: '2026-11-02T00:00:00Z' }], nextCursor: null } }))
  await arena.route(`${path}/net-liquidation`, route => route.fulfill({ json: { competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW', evaluatedAt: new Date().toISOString(),
    valuation: { status: 'available', reason: null, equityKrw: '1111', exits: [{ ruleId: arenaProduct.id, marketId: samsung.marketId, currency: 'KRW', quantity: '2', exitPrice: '102500', exitFee: '0', netProceeds: '205000', kind: 'spot', exitSide: 'sell' }],
      currencies: [{ currency: 'KRW', cashBeforeExits: '99000000', fxRate: '1', fxFeeRate: '0', fxExpiresAt: null }] } } }))
  await arena.goto(`/arena/trade?contest=${contestId}`)
  // The display price has arrived, for the instrument that is held and open in the chart; a phone shows it in the list.
  const shown = arena.locator(width === 390 ? '.terminal-instrument-quote [data-price-value]' : '.terminal-current-quote [data-price-value]').first()
  await expect(shown).toHaveAttribute('data-price-value', '100000')
  for (const text of amounts) await expect(rowOf(arena)).toContainText(text)
  await expect(arena.locator(width === 390 ? '.mobile-account-card' : '[aria-label="내 계좌"]')).toContainText('99,206,000원')
  await expect(shown).toHaveAttribute('data-price-value', '100000')
})

test('amounts: totals of won and dollar rows, halted and unpriced holdings, a changed quantity and the account cash', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page)
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { valuedHolding, practiceTotals } = await load('/src/lib/personal/live-holdings.ts')
    const { accountEquity, sameCash, arenaHolding } = await load('/src/lib/arena/live-equity.ts')
    const { LivePrices } = await load('/src/lib/trading/live-prices.ts')
    const prices = new LivePrices(), asOf = new Date().toISOString()
    const quotes: Record<string, [string, string]> = { 'binance:TSLAUSDT': ['100', 'USD'], 'binance:TSLAUSDT|KRW': ['140000.3', 'KRW'], 'binance:BTCUSDT|KRW': ['5000.3', 'KRW'] }
    prices.follow([{ id: 'binance:TSLAUSDT', currency: 'USD', inWon: true }, { id: 'binance:BTCUSDT|KRW', currency: 'KRW' }],
      () => ({ get: (id: string) => ({ value: quotes[id]?.[0] ?? null, currency: quotes[id]?.[1] ?? '', asOf }), subscribe: () => () => {} }))
    const get = (id: string) => prices.get(id), none = () => ({ price: null, rate: null })
    const usd = { position: { marketId: 'binance-tsla', instrumentId: 'binance:TSLAUSDT', currency: 'USD', quantity: '2', cost: '178', unallocatedBuyFee: '2' }, evidence: null,
      value: { netProceeds: '197', unrealizedNet: '17', netReturnPercent: '9' }, reporting: { rate: '1300', netProceedsKrw: '256100', unrealizedNetKrw: '6100', history: { remainingBasisKrw: '250000' } } }
    const krw = { position: { marketId: 'binance-btc', instrumentId: 'binance:BTCUSDT', currency: 'KRW', quantity: '1' }, evidence: null,
      value: { netProceeds: '4900', unrealizedNet: '-100', netReturnPercent: '-2' }, reporting: { rate: '1', netProceedsKrw: '4900', unrealizedNetKrw: '-100' } }
    const more = { ...usd, position: { ...usd.position, quantity: '3', cost: '278' } }
    const halted = { ...usd, evidence: { valuationBasis: 'pre_halt' } }
    const unpriced = { ...krw, position: { ...krw.position, instrumentId: 'binance:ETHUSDT' }, value: null, reporting: null }
    const leg = { ruleId: 'r', marketId: 'binance-tsla', currency: 'USD', quantity: '2', exitPrice: '99', netProceeds: '197', kind: 'spot' }
    const snapshot = { valuation: { status: 'available', equityKrw: '7', exits: [leg], currencies: [{ currency: 'KRW', fxRate: '1', cashBeforeExits: '1000' }, { currency: 'USD', fxRate: '1300', cashBeforeExits: '10' }] } }
    return {
      usd: valuedHolding(usd, get('binance:TSLAUSDT')), more: valuedHolding(more, get('binance:TSLAUSDT')).pnl, halted: valuedHolding(halted, get('binance:TSLAUSDT')).proceeds, before: valuedHolding(usd, none()).proceeds,
      total: practiceTotals([usd, krw], true, get), partial: practiceTotals([usd], false, get), unpriced: practiceTotals([usd, unpriced], true, get),
      equity: accountEquity(snapshot, get), unknownCash: accountEquity({ valuation: { ...snapshot.valuation, currencies: [{ currency: 'KRW', fxRate: '1' }] } }, get),
      same: sameCash(snapshot, [{ currency: 'KRW', totalCash: '1000.0' }, { currency: 'USD', totalCash: '10' }]), moved: sameCash(snapshot, [{ currency: 'KRW', totalCash: '900' }]),
      haltedLeg: arenaHolding({ valuation: { ...snapshot.valuation, exits: [{ ...leg, valuationBasis: 'pre_halt' }] } }, 'r', '1', 'USD', get('binance:TSLAUSDT'))?.proceeds.toFixed(),
    }
  })
  expect(result).toEqual({
    usd: { proceeds: '200', pnl: '20', percent: '11.111111111111111111111111111111111111111111111111111111111111111111111111111111', krw: '280000.6' },
    more: '20', halted: '197', before: '197',
    // 280,001 + 5,000 as the rows read; the cost is 250,000 + 5,000.
    total: { netProceedsKrw: '285001', unrealizedNetKrw: '30001', netReturnPercent: expect.stringMatching(/^11\.765/) }, partial: null, unpriced: null,
    equity: '274000', unknownCash: '7', same: true, moved: false, haltedLeg: '197',
  })
})
