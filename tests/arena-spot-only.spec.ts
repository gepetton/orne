import { expect, test, type Page } from '@playwright/test'
import { controlDomesticKrwStream } from './domestic-stock-fixture'
import { arenaAccount, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'

const listed = (symbol: string, assetCategory: string, quantityStep: string, id = symbol.toLowerCase()) => ({
  ...arenaProduct, id, code: `${symbol}USDT`, assetId: id, assetCategory, marketId: `binance-${id}`,
  instrumentId: `binance:${symbol}USDT`, unit: 'quoted_contract_unit', currency: 'USD', quantityStep, executionFeeRate: '0',
})
type Listed = ReturnType<typeof listed>
const metals = ['XAG', 'COPPER', 'XAU'].map(symbol => listed(symbol, 'commodity', '1'))
const futuresWords = /선물 매매|펀딩|증거금|청산|레버리지|무기한|최대 배수|선물 포지션|선물 상품/

async function contest(page: Page, products: Listed[], held = products) {
  const posted: Record<string, unknown>[] = []
  await arenaSession(page); await arenaFixture(page, { joined: true })
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname
    const list = (items: unknown[]) => route.fulfill({ json: { items, nextCursor: null } })
    if (path.endsWith('/spot-products')) return list([arenaProduct, ...products])
    const position = (item: Listed) => ({ ...item, productRuleId: item.id, quantity: '5', reservedQuantity: '2', availableQuantity: '3' })
    if (path.endsWith('/spot-positions')) return list(held.map(position))
    const rule = products.find(item => path.endsWith(`/spot-positions/${item.id}`))
    if (rule) return route.fulfill({ json: position(rule) })
    if (path.endsWith('/spot-limit-orders/funding-preview')) {
      const { productRuleId, quantity } = request.postDataJSON()
      return route.fulfill({ json: { productRuleId, requestedQuantity: quantity, currency: 'USD', cashAmount: '20', availableAmount: '100', shortfall: '0', sourceAt: new Date().toISOString(), fx: null } })
    }
    if (path.endsWith('/spot-limit-orders') && request.method() === 'POST') {
      posted.push(request.postDataJSON())
      return route.fulfill({ json: { ...request.postDataJSON(), id: 'limit1', sequence: 1, status: 'open' } })
    }
    return route.fallback()
  })
  return posted
}
const open = (page: Page, extra = '') => page.goto(`/competitions/trade?contest=${contestId}${extra}`)
const orderForm = (page: Page) => page.getByRole('form', { name: '대회 주문' })

test('Arena never asks for futures and opens spot trading for an old futures address', async ({ page }) => {
  await contest(page, metals, [])
  const reads: string[] = []
  page.on('request', request => { if (new URL(request.url()).hostname === 'api.orne.test') reads.push(new URL(request.url()).pathname) })
  // A record left by the removed futures ticket must not disturb the page either.
  await page.addInitScript(id => sessionStorage.setItem(`orne:arena:futures-pending:a0000000-0000-0000-0000-000000000001:${id}`, '{"kind":"exit"}'), contestId)
  await open(page, '&mode=futures')
  await expect(orderForm(page)).toBeVisible()
  await expect(page.locator('.terminal-instruments li')).toHaveCount(4)
  await expect(page.locator('main')).not.toContainText(futuresWords)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.locator('main')).not.toContainText(futuresWords)
  await page.goto(`/competitions?contest=${contestId}&view=rules`)
  const table = page.locator('.arena-rules').getByRole('table')
  for (const text of ['은$ 결제1온스1온스 = 1트로이온스', '구리$ 결제1파운드없음', '금$ 결제1온스1온스 = 1트로이온스']) await expect(table).toContainText(text)
  expect(reads.some(path => path.endsWith('/spot-products'))).toBe(true)
  expect(reads.filter(path => /leverage|futures|funding|liquidation(?!$)|position-exit/.test(path) && !path.endsWith('/net-liquidation'))).toEqual([])
})

for (const fields of ['with', 'without'] as const) test(`live equity follows the price orders fill at, not the display price, ${fields} the server's futures fields`, async ({ page }) => {
  await page.clock.install()
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const old = fields === 'with'
  await page.route('**/me/competitions/*/account', route => route.fulfill({ json: { ...arenaAccount,
    balances: arenaAccount.balances.map(balance => ({ ...balance, ...(old && { isolatedMargin: '5000000' }) })) } }))
  await page.route('**/spot-products?**', route => route.fulfill({ json: { nextCursor: null,
    items: [{ ...arenaProduct, ...(old && { maxLeverage: 3, configurationComplete: true, executionInstrumentId: 'hyperliquid:xyz:SMSN' }) }] } }))
  const stream = await controlDomesticKrwStream(page)
  let reads = 0, exitPrice = '60000', netProceeds = '180000'
  await page.route('**/net-liquidation', route => {
    reads++
    const leg = { marketId: 'binance-samsung', currency: 'KRW', quantity: '3', exitFee: '0', exitPrice, netProceeds, exitSide: 'sell' }
    return route.fulfill({ json: { competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW',
      evaluatedAt: new Date().toISOString(), valuation: { status: 'available', equityKrw: '1', currencies: [{ currency: 'KRW', fxRate: '1', fxFeeRate: '0', fxExpiresAt: null, cashBeforeExits: old ? '99640000' : '99820000' }],
        exits: old ? [{ ...leg, kind: 'spot', marginId: null }, { ...leg, kind: 'perpetual', marginId: 'margin1', exitSide: 'buy', quantity: '1', exitPrice: '120000', netProceeds: '180000' }] : [leg] } } })
  })
  await open(page)
  const metrics = page.locator('.arena-equity')
  const instrument = arenaProduct.instrumentId, source = 'hyperliquid:xyz:SMSN'
  await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument }))
  await expect.poll(() => reads).toBe(1)
  /** The price orders fill at, with a display price 2,000 won below it. */
  async function tick(value: string, initial = false) {
    const now = await page.evaluate(() => Date.now()), display = String(Number(value) - 2000)
    stream.sendQuotes([{ key: `${instrument}|KRW`, currency: 'KRW', value, status: 'single_market', reasons: [], asOf: new Date(now).toISOString() } as { key: string }])
    await stream.send(initial ? 'snapshot' : 'quotes', { items: [{ instrumentId: instrument, sourceInstrument: source,
      state: 'available', value: display, asOf: new Date(now).toISOString(), fxObservedAt: new Date(now - 1000).toISOString(),
      expiresAt: new Date(now + 29000).toISOString() }], bars: { [source]: [] } }, instrument)
    await expect(page.locator('.terminal-current-quote [data-price-value]').first()).toHaveAttribute('data-price-value', display)
  }
  await tick('60000', true)
  await expect(metrics).toContainText('100,000,000원')
  await tick('60200')
  await expect(metrics).toContainText('100,000,600원')
  await tick('59900')
  await expect(metrics).toContainText('99,999,700원')
  expect(reads).toBe(1)
  // A poll with the same quantity and cash changes nothing, whatever the server would sell for.
  exitPrice = '59900'; netProceeds = '179700'
  await page.clock.fastForward(15001)
  await expect.poll(() => reads).toBe(2)
  await expect(metrics).toContainText('99,999,700원')
  await tick('60000')
  await expect(metrics).toContainText('100,000,000원')
  await stream.send('quotes', { items: [{ instrumentId: instrument, sourceInstrument: source, state: 'unavailable', displayInvalidated: true }] }, instrument)
  stream.sendQuotes([{ key: `${instrument}|KRW`, currency: 'KRW', value: null, status: 'unavailable', reasons: [], asOf: null } as { key: string }])
  // The last price stays when quotes stop.
  await page.waitForTimeout(300)
  await expect(metrics).toContainText('100,000,000원')
})

for (const [name, id, unit, size, quantity] of [['은', 'xag', '온스', '1트로이온스', '2'], ['구리', 'copper', '파운드', '1파운드', '3'], ['금', 'xau', '온스', '1트로이온스', '2']] as const) {
  test(`${name} is bought in whole ${unit} as spot`, async ({ page }) => {
    const posted = await contest(page, metals)
    await open(page)
    const row = page.locator('.terminal-instruments li').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) })
    await expect(row).toContainText(`${size} 단위`)
    await row.getByRole('button').click()
    await expect(page.locator('.detail-pair')).toContainText(`${size.slice(1)}당 달러`)
    await expect(page.locator('.detail-price-notice')).toContainText('참고용 추정가')
    await page.getByRole('button', { name: '가격 안내' }).click()
    await expect(page.getByRole('dialog', { name: '추정가 안내' })).toContainText('선물 호가와 환율 등을 바탕으로 계산한 참고값이며, 실제 거래가격과 다를 수 있어요.')
    await page.keyboard.press('Escape')
    const form = orderForm(page)
    await form.getByRole('button', { name: '매도', exact: true }).click()
    await expect(form).toContainText(`매도 가능3${unit}`)
    await form.getByRole('button', { name: '매수', exact: true }).click()
    await form.getByRole('button', { name: '지정가', exact: true }).click()
    await page.getByLabel('주문가격', { exact: false }).fill('10')
    const input = page.getByLabel('수량', { exact: true })
    await expect(form.locator('.terminal-quantity').filter({ has: input })).toContainText(unit)
    await input.fill('1.5')
    await expect(form.getByRole('button', { name: '매수 주문' })).toBeDisabled()
    await input.fill(quantity)
    await form.getByRole('button', { name: '매수 주문' }).click()
    const dialog = page.getByRole('dialog', { name: `${name} ${quantity}${unit}를 매수할까요?` })
    await expect(dialog).toContainText('지정가 $10.00')
    await expect(dialog).not.toContainText('계약')
    await dialog.getByRole('button', { name: '주문', exact: true }).click()
    await expect.poll(() => posted.length).toBe(1)
    expect(posted[0]).toMatchObject({ productRuleId: id, side: 'buy', quantity })
    await expect(page.getByRole('region', { name: '보유 종목' })).toContainText(`5${unit}`)
  })
}
