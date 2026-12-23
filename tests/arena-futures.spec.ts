import { test, expect, type Page } from '@playwright/test'
import { controlDomesticKrwStream } from './domestic-stock-fixture'
import { arenaFixture, arenaSession, arenaProduct, arenaAccount, contestId } from './arena-fixture'

async function futures(page: Page, options: { lost?: boolean; shortage?: boolean; unavailable?: boolean; maxLeverage?: number; exitLost?: boolean; closed?: boolean; historical?: boolean; won?: boolean; fx?: boolean; expired?: boolean; rejectCap?: boolean; source?: string | null; offsetOnly?: boolean } = {}) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const currency = options.won ? 'KRW' : options.fx ? 'USD' : 'USDT'
  const previews: Record<string, unknown>[] = []
  const posted: { path: string; body: Record<string, unknown> }[] = [], markets: Record<string, unknown>[] = [], limits: Record<string, unknown>[] = [], exits: Record<string, unknown>[] = [], fundingQueries: string[] = []
  // A lost request fails the first try and both quiet resends, so the member's own retry is what lands.
  let lost = options.lost ? 3 : 0, exitLost = options.exitLost ? 3 : 0, cancelled = 0, remaining = options.historical ? '0' : '2'
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname, method = r.method()
    if (!p.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (p.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, tradingEnabled: !options.closed, balances: [{ currency: 'USDT', availableCash: '10000', reservedCash: '0', isolatedMargin: '200' }] } })
    if (p.endsWith('/leverage-products')) return route.fulfill({ json: { items: [{ ...arenaProduct, executionInstrumentId: options.source === null ? undefined : options.source ?? arenaProduct.executionInstrumentId, currency, maxLeverage: options.maxLeverage ?? 3 }], nextCursor: null } })
    if (p.endsWith('/leverage-positions/margin1/product')) return route.fulfill({ json: { ...arenaProduct, currency: 'USDT', tradingEnabled: false } })
    if (p.endsWith('/leverage-positions')) return route.fulfill({ json: { items: remaining === '0' ? [] : [{ marginId: 'margin1', productRuleId: 'rule1', currency, side: 'long', quantity: remaining, averageEntryPrice: options.won ? '61500.75' : '100', postedMargin: remaining === '2' ? '200' : '150', contributedMargin: '200' }], nextCursor: null } })
    if (p.endsWith('/funding-preview')) {
      const body = r.postDataJSON()
      previews.push(body)
      expect(body).not.toHaveProperty('autoFx')
      const expiresAt = new Date(Date.now() + (options.expired ? -1000 : 120000)).toISOString()
      const fx = options.fx ? { mode: 'market_cross_reference', quoteId: 'q' + previews.length, fromCurrency: 'KRW', toCurrency: currency, rate: '0.0007', feeRate: '0', sourceAvailable: options.shortage ? '1' : '100000', requiredDebitAmount: '20000', feeAmount: '20', creditedAmount: '12.345', sourceAt: new Date().toISOString(), expiresAt, sourceSufficient: !options.shortage } : null
      const shortfall = options.shortage || options.fx ? '12.345' : '0'
      const common = { productRuleId: body.productRuleId, currency, fx }
      if (p.endsWith('/leverage-limit-orders/funding-preview')) {
        expect(body.reduceOnly).toBe(false)
        return route.fulfill({ json: { ...common, requiredAmount: '15', openingReserve: options.offsetOnly ? '0' : '15', shortfall } })
      }
      expect(body).not.toHaveProperty('type')
      return route.fulfill(options.unavailable ? { status: 409, json: { code: 'SOURCE_POLICY_UNRESOLVED' } } : { json: { ...common, closedQuantity: '2', openedQuantity: options.offsetOnly ? '0' : '0.5', releasedMargin: '200', realizedPnl: '20', closingFee: '0.044', cashReturn: '219.956', initialMargin: '18.333333333333333333', openingFee: '0.011', openingRequiredCash: '18.344333333333333333', additionalCashRequired: shortfall, availableCash: '10000', cashShortfall: shortfall, affordable: shortfall === '0', sourceAt: new Date().toISOString(), estimatedFilledQuantity: '2.5', unfilledQuantity: '0.5' } })
    }
    if (p.endsWith('/leverage-orders')) {
      if (method === 'GET') return route.fulfill({ json: { items: markets, nextCursor: null } })
      const body = r.postDataJSON(); posted.push({ path: p, body }); expect(r.headers().authorization).toMatch(/^Bearer /)
      if (!markets.length) markets.push({ ...body, id: 'order1', entryId: 'entry1', closedQuantity: '2', openedQuantity: '0.5', filledQuantity: '2.5', cancelledQuantity: '0.5', status: 'partially_filled', reason: 'LIQUIDITY_EXHAUSTED', createdAt: new Date().toISOString() })
      if (lost > 0) { lost--; return route.abort('failed') }
      return route.fulfill({ json: markets[0] })
    }
    if (p.endsWith('/leverage-limit-orders')) {
      if (method === 'GET') return route.fulfill({ json: limits })
      const body = r.postDataJSON(); posted.push({ path: p, body })
      if (options.rejectCap) return route.fulfill({ status: 409, json: { code: 'AUTO_FX_DEBIT_LIMIT_EXCEEDED' } })
      limits.push({ ...body, id: 'limit1', sequence: 1, remainingQuantity: body.quantity, filledQuantity: '0', cancelledQuantity: '0', currency: 'USDT', reservedAmount: '0', status: 'open', createdAt: new Date().toISOString() })
      return route.fulfill({ json: limits[0] })
    }
    if (p.endsWith('/leverage-limit-orders/limit1/cancel')) { cancelled++; expect(r.postData()).toBeNull(); limits[0] = { ...limits[0], remainingQuantity: '0', cancelledQuantity: limits[0].quantity, status: 'cancelled' }; return route.fulfill({ json: limits[0] }) }
    if (p.endsWith('/risk-preview')) return route.fulfill(options.unavailable ? { status: 409, json: { code: 'SIMULATION_QUOTE_STALE' } } : { json: { currency: 'USDT', price: '110', pricePnl: '20', postedMargin: '200', equity: '220', maintenanceMargin: '1.1', liquidationThreshold: '2.2', liquidationRequired: false, exitFee: '0.044', exitReturn: '219.956', sourceAt: new Date().toISOString() } })
    if (p.endsWith('/exit-preview')) return route.fulfill(options.unavailable ? { status: 409, json: { code: 'SIMULATION_QUOTE_STALE' } } : { json: { marginId: 'margin1', currency: 'USDT', quantity: u.searchParams.get('quantity'), price: '110', releasedMargin: '50', realizedPnl: '5', fee: '0.011', cashReturn: '54.989', remainingQuantity: '1.5', remainingMargin: '150', sourceAt: new Date().toISOString(), tradingEnabled: true } })
    if (p.endsWith('/leverage-positions/margin1/exits')) {
      if (method === 'GET') return route.fulfill({ json: { items: exits, nextCursor: null } })
      const body = r.postDataJSON(); posted.push({ path: p, body })
      if (!exits.length) { remaining = '1.5'; exits.push({ id: 'exit1', marginId: 'margin1', currency: 'USDT', quantity: body.quantity, price: '110', releasedMargin: '50', realizedPnl: '5', fee: '0.011', cashReturn: '54.989', remainingQuantity: '1.5', remainingMargin: '150', exitedAt: new Date().toISOString() }) }
      if (exitLost > 0) { exitLost--; return route.abort('failed') }
      return route.fulfill({ json: exits[0] })
    }
    if (p.endsWith('/funding')) {
      fundingQueries.push(u.search); expect(u.searchParams.has('after')).toBe(false)
      return route.fulfill({ json: { currency: 'USDT', items: [{ id: u.searchParams.has('afterId') ? 'f2' : 'f1', settlementAt: '2026-11-06T00:00:00Z', appliedDelta: u.searchParams.has('afterId') ? '0.00123' : '-0.00456', balanceAfter: '199.99544', rateType: 'regular', ...(u.searchParams.has('afterId') ? {} : { rateUnit: 'ratio', appliedRate: '-0.000125' }), excessLoss: '0' }], nextEventCursor: u.searchParams.has('afterId') ? null : 'f1' } })
    }
    if (p.endsWith('/leverage-entries') && (options.historical || markets.length > 0)) return route.fulfill({ json: { items: [{ id: 'entry1', code: 'BTCUSDT', currency: 'USDT', side: 'long', quantity: '2', leverage: 3, price: '100', initialMargin: '66.666666666666666667', openingFee: '0.04', openedAt: '2026-11-06T00:00:00Z', margin: { id: 'margin1', status: options.historical ? 'released' : 'held', postedBalance: options.historical ? '0' : '200' } }], nextCursor: null } })
    if (p.endsWith('/close')) return route.fulfill(options.historical ? { json: { kind: 'price_liquidation', closedAt: '2026-11-06T00:05:00Z', currency: 'USDT', pricePnl: '-67', unpaidFunding: '0', fee: '0.2', returnedAmount: '0', excessLoss: '0.533333333333333333' } } : { status: 404, json: { code: 'NOT_FOUND' } })
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  await expect(page.getByRole('form', { name: '대회 선물 주문' })).toBeVisible()
  return { posted, previews, cancelled: () => cancelled, fundingQueries }
}

for (const source of [null, 'binance:SAMSUNGUSDT', 'hyperliquid:xyz:SKHX']) {
  test(`Samsung entries require its chart contract, received ${source}`, async ({ page }) => {
    const f = await futures(page, { source })
    const ticket = page.getByRole('form', { name: '대회 선물 주문' })
    await expect(ticket.getByText('Hyperliquid 호가 연결 전까지 신규 주문을 받지 않습니다.')).toBeVisible()
    await expect(ticket.getByRole('button', { name: '롱 주문' })).toBeDisabled()
    await expect(ticket.getByRole('button', { name: '지정가' })).toBeDisabled()
    expect(f.previews).toHaveLength(0)
    expect(f.posted).toHaveLength(0)
  })
}

test('temporarily closed native futures recover while visible and recheck on return', async ({ page }) => {
  await page.clock.install()
  const f = await futures(page, { won: true })
  let reads = 0, enabled = false
  await page.route('**/leverage-products?**', route => {
    reads++
    return route.fulfill({ json: { items: [{ ...arenaProduct, marketId: 'hl-smsn', currency: 'KRW', tradingEnabled: enabled }], nextCursor: null } })
  })
  await page.reload()
  await page.getByRole('button', { name: '선물 매매', exact: true }).click()
  const submit = page.getByRole('button', { name: '롱 주문' })
  await expect(page.getByText('조회 전용', { exact: true })).toBeVisible()
  await expect(submit).toBeDisabled()
  await expect.poll(() => reads).toBe(1)
  enabled = true
  await page.clock.fastForward(30_001)
  await expect.poll(() => reads).toBe(2)
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await expect(submit).toBeEnabled()
  expect(reads).toBe(2)
  await page.clock.fastForward(60_001)
  expect(reads).toBe(2)
  async function visibility(hidden: boolean) {
    await page.evaluate(value => {
      Object.defineProperty(document, 'hidden', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  }
  enabled = false
  await visibility(true)
  await visibility(false)
  await expect(submit).toBeDisabled()
  expect(reads).toBe(3)
  await visibility(true)
  await page.clock.fastForward(60_001)
  expect(reads).toBe(3)
  enabled = true
  await visibility(false)
  await expect(submit).toBeEnabled()
  expect(reads).toBe(4)
  expect(f.posted).toHaveLength(0)
})

test('the November domestic futures remain browsable with both entry directions closed', async ({ page }) => {
  const f = await futures(page, { won: true })
  const contracts = [
    ['samsung', 'SAMSUNG', '삼성전자'], ['skhynix', 'SKHYNIX', 'SK하이닉스'], ['hyundai', 'HYUNDAI', '현대자동차'],
  ]
  const items = contracts.map(([market, symbol]) => ({ ...arenaProduct, id: market, marketId: 'binance-' + market,
    instrumentId: `binance:${symbol}USDT`, executionInstrumentId: `binance:${symbol}USDT`, currency: 'KRW', tradingEnabled: false }))
  await page.route('**/leverage-products?**', route => route.fulfill({ json: { items, nextCursor: null } }))
  await page.reload()
  await page.getByRole('button', { name: '선물 매매', exact: true }).click()
  const list = page.getByRole('complementary', { name: '선물 거래 종목' })
  await expect(list.getByRole('button', { name: /조회 전용/ })).toHaveCount(3)
  for (const [, , name] of contracts) {
    await list.getByRole('button', { name: new RegExp(name) }).click()
    await expect(page.getByRole('region', { name: '선택한 종목 차트' })).toContainText(name)
    const ticket = page.getByRole('form', { name: '대회 선물 주문' })
    await expect(ticket.getByRole('button', { name: '숏', exact: true })).toBeDisabled()
    await expect(ticket.getByRole('button', { name: '롱 주문' })).toBeDisabled()
  }
  expect(f.previews).toHaveLength(0)
  expect(f.posted).toHaveLength(0)
})

for (const [symbol, coin, company] of [
  ['SAMSUNG', 'SMSN', '삼성전자'], ['SKHYNIX', 'SKHX', 'SK하이닉스'], ['HYUNDAI', 'HYUNDAI', '현대자동차'],
]) {
  test(`November Hyperliquid replaces the old ${company} entry rule without losing its chart or existing position`, async ({ page }) => {
    const f = await futures(page, { won: true })
    const instrumentId = `binance:${symbol}USDT`
    const oldRule = { ...arenaProduct, marketId: 'binance-' + symbol.toLowerCase(), instrumentId,
      currency: 'KRW', executionInstrumentId: instrumentId, tradingEnabled: false }
    const newRule = { ...oldRule, id: 'hl-rule-' + coin, marketId: 'hl-' + coin.toLowerCase(),
      executionInstrumentId: 'hyperliquid:xyz:' + coin, tradingEnabled: true }
    await page.route('**/leverage-products?**', route => route.fulfill({ json: { items: [oldRule, newRule], nextCursor: null } }))
    await page.reload()
    await page.getByRole('button', { name: '선물 매매', exact: true }).click()
    await expect(page.locator('.terminal-instruments li')).toHaveCount(1)
    await expect(page.locator('.terminal-instruments li')).toContainText(company)
    await expect(page.getByRole('region', { name: '선택한 종목 차트' })).toContainText(company)
    await expect(page.getByRole('region', { name: '선물 보유 포지션' })).toContainText(company)
    await page.getByRole('button', { name: '시장가', exact: true }).click()
    await page.getByRole('button', { name: '숏', exact: true }).click()
    await page.getByRole('button', { name: '숏 주문' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(f.previews.at(-1)?.productRuleId).toBe(newRule.id)
    await page.getByRole('dialog').getByRole('button', { name: '동의하고 선물 주문' }).click()
    await expect.poll(() => f.posted.at(-1)?.body.productRuleId).toBe(newRule.id)
  })
}

test('copper limit keeps the third decimal through the draft, preview and order', async ({ page }) => {
  const f = await futures(page, { fx: true })
  const product = { ...arenaProduct, marketId: 'binance-copper', instrumentId: 'binance:COPPERUSDT',
    assetId: 'copper', assetCategory: 'commodity', code: 'COPPERUSDT', currency: 'USD' }
  await page.route('**/leverage-products?**', route => route.fulfill({ json: { items: [product], nextCursor: null } }))
  await page.route('**/instruments/reference-prices?**', route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item')
    return route.fulfill({ json: { items: keys.map(key => ({
      key, currency: key.split('|')[1], value: '5.123', status: 'single_market', reasons: [], asOf: new Date().toISOString(),
    })) } })
  })
  await page.reload()
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매' }).click()
  const form = page.getByRole('form', { name: '대회 선물 주문' })
  await expect(async () => {
    await form.getByRole('button', { name: '지정가', exact: true }).click()
    await expect(form.getByLabel('주문가격')).toHaveValue('5.123', { timeout: 1000 })
  }).toPass({ timeout: 5000 })
  await form.getByRole('button', { name: '롱 주문' }).click()
  const dialog = page.getByRole('dialog', { name: '구리 롱 1계약 주문' })
  await expect(dialog.getByRole('heading', { name: '구리 롱 1계약 주문', exact: true })).toBeVisible()
  await expect(dialog.getByTitle('5.123')).toHaveText('지정가 $5.123')
  expect(f.previews[0].limitPrice).toBe('5.123')
  await dialog.getByRole('button', { name: '동의하고 선물 주문' }).click()
  await expect.poll(() => f.posted[0]?.body.limitPrice).toBe('5.123')
})

test('short IOC displays reversal, actual margin, and recovers identical request after reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const f = await futures(page, { lost: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  const form = page.getByRole('form', { name: '대회 선물 주문' })
  await expect(form.getByRole('button', { name: '롱', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(form.getByRole('button', { name: '롱 주문', exact: true })).toBeVisible()
  await form.getByRole('button', { name: '숏', exact: true }).click(); await page.getByLabel('레버리지', { exact: true }).selectOption('3'); await page.getByLabel('수량', { exact: true }).fill('3')
  await form.getByRole('button', { name: '숏 주문', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '삼성전자 숏 3계약 주문' })
  await expect(dialog).toContainText('주문 수량3계약')
  await expect(dialog).toContainText('기존 포지션 종료 수량2')
  await expect(dialog).not.toContainText(/신규 진입 수량|추가 필요 자금/)

  await dialog.getByRole('button', { name: '동의하고 선물 주문' }).click()
  await expect(form.getByRole('button', { name: '선물 주문 다시 보내기' })).toBeVisible({ timeout: 10_000 })
  await expect(dialog).toHaveCount(0)
  await page.reload(); await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  await page.getByRole('button', { name: '선물 주문 다시 보내기' }).click()
  await expect(page.getByRole('button', { name: '선물 주문 다시 보내기' })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: '부분 체결 · 체결 2.5 · 취소 0.5' })).toHaveCount(0)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.getByRole('button', { name: '상세보기', exact: true })).toHaveCount(1)
  await page.getByRole('button', { name: '상세보기', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('체결 수량2.5계약')
  await expect(page.getByRole('dialog').getByRole('button', { name: '정산 내역' })).toHaveCount(0)
  const receipt = page.getByRole('dialog', { name: '삼성전자 숏 3배 상세' })
  await expect(receipt).toContainText('기존 롱 종료2계약')
  await expect(receipt).toContainText('신규 숏 진입0.5계약')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await receipt.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  expect(f.posted).toHaveLength(4); expect(new Set(f.posted.map(item => JSON.stringify(item))).size).toBe(1); expect(f.posted[0].body).toEqual({ clientKey: expect.any(String), productRuleId: 'rule1', quantity: '3', leverage: 3, side: 'short', mode: 'simulation' })
  expect(errors).toEqual([])
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '/tmp/orne-arena-futures.png', fullPage: true, animations: 'disabled' })
})

test('standard limit order allows reversal with a GTC payload and cancellation refreshes it', async ({ page }) => {
  const f = await futures(page, { maxLeverage: 1 })
  await expect(page.getByLabel('레버리지', { exact: true }).locator('option')).toHaveCount(1)
  const form = page.getByRole('form'); await form.getByRole('button', { name: '숏', exact: true }).click(); await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격').fill('110.123456789'); await page.getByLabel('수량', { exact: true }).fill('0.5'); await expect(form.getByRole('checkbox', { name: '포지션 축소만' })).toHaveCount(0)
  await form.getByRole('button', { name: /^(롱|숏) 주문$/ }).click(); await page.getByRole('dialog').getByRole('button', { name: '동의하고 선물 주문' }).click()
  expect(f.previews).toEqual([f.posted[0].body])
  expect(f.posted[0].body).toEqual({ clientKey: expect.any(String), productRuleId: 'rule1', quantity: '0.5', leverage: 1, side: 'short', mode: 'simulation', limitPrice: '110.123456789', timeInForce: 'GTC', reduceOnly: false })
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '주문 취소' }).click(); await expect(page.getByRole('button', { name: '주문 취소' })).toHaveCount(0); expect(f.cancelled()).toBe(1)
})

test('KRW position shows whole won and opens close without placing an order', async ({ page }) => {
  const f = await futures(page, { won: true })
  const table = page.getByRole('region', { name: '선물 보유 포지션' })
  await expect(table.getByRole('cell', { name: '61,501원' })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: '격리 증거금' })).toHaveCount(0)
  await table.getByRole('button', { name: '청산', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '삼성전자 청산' })).toBeVisible()
  expect(f.posted).toEqual([])
})

test('legacy Samsung position uses its own exit quote while the chart follows Hyperliquid', async ({ page }) => {
  const stream = await controlDomesticKrwStream(page)
  await futures(page, { won: true, source: null })
  const equity = '99998500'
  await page.route('**/net-liquidation', route => route.fulfill({ json: {
    competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW', evaluatedAt: new Date().toISOString(),
    valuation: { status: 'available', equityKrw: equity, currencies: [], exits: [{
      kind: 'perpetual', ruleId: 'rule1', marginId: 'margin1', marketId: 'binance-samsung', currency: 'KRW',
      quantity: '2', exitPrice: '61000', exitSide: 'sell', exitFee: '0', netProceeds: '122000',
    }] },
  } }))
  await page.reload()
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  const instrument = arenaProduct.instrumentId
  await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument }))
  const now = Date.now()
  await stream.send('snapshot', { items: [{ instrumentId: instrument, sourceInstrument: 'hyperliquid:xyz:SMSN',
    state: 'available', value: '65000', asOf: new Date(now).toISOString(), fxObservedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 29000).toISOString() }], bars: { 'hyperliquid:xyz:SMSN': [] } }, instrument)
  await expect(page.locator('.terminal-current-quote [data-price-value]').first()).toHaveAttribute('data-price-value', '65000')
  const row = page.getByRole('region', { name: '선물 보유 포지션' }).getByRole('row').last()
  await expect(row.getByRole('cell').nth(2)).toHaveText('61,000원')
  await expect(row.getByRole('cell').nth(4)).toContainText('-1,002원')
  await expect(page.locator('.arena-equity')).toContainText('99,998,500원')
})

test('Samsung holding follows each chart tick and clears an invalidated price', async ({ page }) => {
  const stream = await controlDomesticKrwStream(page)
  await futures(page, { won: true })
  const instrument = arenaProduct.instrumentId
  await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument }))
  const now = Date.now()
  const row = { instrumentId: instrument, sourceInstrument: 'hyperliquid:xyz:SMSN', state: 'available',
    fxObservedAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 29000).toISOString() }
  const table = page.getByRole('region', { name: '선물 보유 포지션' })
  const chart = page.locator('.terminal-current-quote [data-price-value]').first()
  for (const [i, value] of ['61510', '61525'].entries()) {
    await stream.send(i === 0 ? 'snapshot' : 'quotes', { items: [{ ...row, value, asOf: new Date(now + i).toISOString() }], bars: { [row.sourceInstrument]: [] } }, instrument)
    await expect(chart).toHaveAttribute('data-price-value', value)
    await expect(table.getByRole('cell', { name: (Number(value) * 2).toLocaleString('ko-KR') + '원', exact: true })).toBeVisible()
    await expect(table.getByRole('cell', { name: Number(value).toLocaleString('ko-KR') + '원', exact: true })).toBeVisible()
  }
  await expect(table).toContainText('+49원+24.25%')
  await stream.send('quotes', { items: [{ instrumentId: instrument, sourceInstrument: row.sourceInstrument,
    state: 'unavailable', displayInvalidated: true }] }, instrument)
  await expect(chart).toHaveCount(0)
  await expect(table.getByRole('cell', { name: '—', exact: true })).toHaveCount(3)
})

test('partial exit separates released margin, pnl, fee and retries same reduce-only request', async ({ page }) => {
  const f = await futures(page, { exitLost: true })
  await page.getByRole('button', { name: '청산', exact: true }).click(); const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('청산 기준 평가액2.2 USDT')
  await page.getByLabel('종료 수량', { exact: true }).fill('0.5'); await dialog.getByRole('button', { name: '포지션 종료 확인', exact: true }).click()
  const review = dialog.getByRole('region', { name: '포지션 종료 확인' }); await expect(review).toContainText('반환 증거금50'); await expect(review).toContainText('실현손익5'); await expect(review).toContainText('종료 수수료0.011'); await expect(review).toContainText('예상 반환액54.989')
  await review.getByRole('button', { name: '동의하고 포지션 종료' }).click(); await dialog.getByRole('button', { name: '포지션 종료 다시 보내기' }).click({ timeout: 10_000 })
  await expect(dialog).toContainText('포지션을 종료했어요. 반환액 54.989 USDT, 남은 수량 1.5')
  expect(f.posted).toHaveLength(4); expect(new Set(f.posted.map(item => JSON.stringify(item))).size).toBe(1); expect(f.posted[0].path).toContain('/leverage-positions/margin1/exits'); expect(f.posted[0].body).toEqual({ clientKey: expect.any(String), quantity: '0.5', mode: 'simulation' })
})

test('funding uses event cursor preserving sub-cent delta and missing close is not zero', async ({ page }) => {
  const f = await futures(page)
  await page.getByRole('button', { name: '청산', exact: true }).click(); const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('-0.00456 USDT')
  await expect(dialog.getByTitle('-0.000125')).toHaveText('-0.0125%')
  await dialog.getByRole('navigation', { name: '펀딩 내역 페이지' }).getByRole('button', { name: '다음' }).click(); await expect(dialog).toContainText('0.00123 USDT')
  await expect(dialog.getByText('적용 펀딩률')).toHaveCount(0)
  expect(f.fundingQueries.some(q => q.includes('afterId=f1'))).toBe(true)
  await dialog.getByRole('button', { name: '강제청산·대회 종료 정산 확인' }).click(); await expect(dialog).toContainText('강제청산·대회 종료 정산 기록이 없습니다')
  expect(f.posted).toEqual([])
})

test('insufficient collateral prevents order and does not auto exchange', async ({ page }) => {
  const f = await futures(page, { shortage: true, fx: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: /^(롱|숏) 주문$/ }).click(); await expect(page.getByRole('dialog')).toContainText('원화 잔액이 부족')
  await expect(page.getByRole('dialog').getByRole('button', { name: '동의하고 선물 주문' })).toBeDisabled(); expect(f.posted).toEqual([])
})

test('unavailable quotes block entry and exit preview without fabricated risk values', async ({ page }) => {
  const f = await futures(page, { unavailable: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: /^(롱|숏) 주문$/ }).click(); await expect(page.getByRole('alert').filter({ hasText: '모의매매가 아직 활성화되지 않았습니다' })).toBeVisible()
  await page.getByRole('button', { name: '청산', exact: true }).click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('button', { name: '평가 다시 확인' })).toBeVisible()
  await page.getByLabel('종료 수량', { exact: true }).fill('0.5'); await dialog.getByRole('button', { name: '포지션 종료 확인', exact: true }).click()
  await expect(dialog).toContainText('최신 호가를 확인하지 못했습니다'); await expect(dialog.getByRole('button', { name: '동의하고 포지션 종료' })).toHaveCount(0); expect(f.posted).toEqual([])
})

test('closed competition account disables new futures orders', async ({ page }) => {
  const f = await futures(page, { closed: true })
  await expect(page.getByRole('button', { name: /^(롱|숏) 주문$/ })).toBeDisabled(); expect(f.posted).toEqual([])
})


test('closed position order details omit the settlement action', async ({ page }) => {
  const f = await futures(page, { historical: true })
  await expect(page.getByRole('button', { name: '청산', exact: true })).toHaveCount(0)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '상세보기', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('진입 가격')
  await expect(dialog.getByRole('button', { name: '정산 내역' })).toHaveCount(0)
  expect(f.posted).toEqual([])
})

test('frozen price filters enforce price increments and minimum value on entry orders', async ({ page }) => {
  await futures(page)
  await page.route('https://api.orne.test/api/v1/**/leverage-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, priceTick: '0.05', minNotional: '50' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('0.1')
  await page.getByLabel('주문가격', { exact: true }).fill('100.01')
  await expect(page.getByRole('alert')).toContainText('0.05 단위')
  await page.getByLabel('주문가격', { exact: true }).fill('100')
  await expect(page.getByRole('alert')).toContainText('최소 주문금액은 50')
  await expect(page.getByRole('button', { name: /^(롱|숏) 주문$/ })).toBeDisabled()
  await page.getByLabel('수량', { exact: true }).fill('1')
  await expect(page.getByRole('button', { name: /^(롱|숏) 주문$/ })).toBeEnabled()
})

test('quantity limits distinguish market maximum from limit maximum', async ({ page }) => {
  await futures(page)
  await page.route('https://api.orne.test/api/v1/**/leverage-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, minQuantity: '0.5', marketMinQuantity: '1', marketMaxQuantity: '2' }], nextCursor: null } }))
  await page.reload(); await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('3')
  await expect(page.getByRole('alert')).toContainText('시장가 최대 주문 수량은 2')
  await expect(page.getByRole('button', { name: /^(롱|숏) 주문$/ })).toBeDisabled()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격', { exact: true }).fill('100')
  await expect(page.getByRole('button', { name: /^(롱|숏) 주문$/ })).toBeEnabled()
  await expect(page.getByLabel('수량', { exact: true })).toHaveValue('3')
})

test('excluded energy futures keep existing position exit access', async ({ page }) => {
  const f = await futures(page)
  await page.route('**/leverage-positions/margin1/product', route => route.fulfill({ json: { ...arenaProduct, instrumentId: 'binance:NATGASUSDT', code: 'NATGASUSDT' } }))
  await page.route('https://api.orne.test/api/v1/**/leverage-products?**', route => route.fulfill({ json: { items: [{ ...arenaProduct, code: 'NATGASUSDT', marketId: 'binance-natgas', assetId: 'natgas', instrumentId: 'binance:NATGASUSDT' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  await expect(page.locator('.terminal-instruments li')).toHaveCount(0)
  await page.getByRole('button', { name: '청산', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('천연가스')
  await page.getByLabel('종료 수량', { exact: true }).fill('0.5')
  await dialog.getByRole('button', { name: '포지션 종료 확인', exact: true }).click()
  await dialog.getByRole('region', { name: '포지션 종료 확인' }).getByRole('button', { name: '동의하고 포지션 종료' }).click()
  await expect(dialog).toContainText('종료 완료')
  expect(f.posted[0].path).toContain('/leverage-positions/margin1/exits')
  expect(f.posted[0].body).toMatchObject({ quantity: '0.5', mode: 'simulation' })
})

test('held delisted futures can submit only a capped opposite-side GTC from management', async ({ page }) => {
  const f = await futures(page)
  let ownerReads = 0
  await page.route('**/leverage-products?**', route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.route('**/leverage-positions/margin1/product', route => {
    ownerReads++
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { ...arenaProduct, currency: 'USDT', assetId: 'eth', assetCategory: 'crypto',
      instrumentId: 'binance:ETHUSDT', marketId: 'binance-eth', code: 'ETHUSDT', tradingEnabled: false, priceTick: '0.05', quantityStep: '0.1' } })
  })
  await page.reload()
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매' }).click()
  await expect(page.locator('.terminal-instruments li')).toHaveCount(0)
  await expect(page.getByText('보유 포지션', { exact: true }).last()).toBeVisible()
  await expect(page.getByRole('region', { name: '선물 보유 포지션' })).toContainText('이더리움')
  expect(ownerReads).toBeGreaterThan(0)
  await page.getByRole('button', { name: '청산', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('이더리움')
  await dialog.getByRole('button', { name: '지정가', exact: true }).click()
  await dialog.getByLabel('종료 지정가', { exact: false }).fill('110.01')
  await dialog.getByLabel('종료 수량', { exact: true }).fill('1')
  const prepare = dialog.getByRole('button', { name: '포지션 종료 확인', exact: true })
  await expect(prepare).toBeDisabled()
  await dialog.getByLabel('종료 지정가', { exact: false }).fill('110.05')
  await dialog.getByLabel('종료 수량', { exact: true }).fill('3')
  await expect(prepare).toBeDisabled()
  await dialog.getByLabel('종료 수량', { exact: true }).fill('0.5')
  await prepare.click()
  await expect(dialog).toContainText('지정가 110.05 USDT')
  await dialog.getByRole('button', { name: '지정가 종료 주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0].body).toEqual({ clientKey: expect.any(String), productRuleId: 'rule1', side: 'short', mode: 'simulation', quantity: '0.5', limitPrice: '110.05', leverage: 1, timeInForce: 'GTC', reduceOnly: true })
  expect(f.previews).toHaveLength(0)
})

test('missing owner futures rules block close requests in management', async ({ page }) => {
  const f = await futures(page)
  await page.route('**/leverage-positions/margin1/product', route => route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } }))
  await page.getByRole('button', { name: '청산', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('보유 포지션의 주문 조건을 확인할 수 없어요')
  await dialog.getByLabel('종료 수량', { exact: true }).fill('0.5')
  await expect(dialog.getByRole('button', { name: '포지션 종료 확인' })).toBeDisabled()
  expect(f.posted).toHaveLength(0)
})

test('market entry authorizes only the previewed KRW cap and replays the identical body after loss', async ({ page }) => {
  const f = await futures(page, { fx: true, lost: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: /^(롱|숏) 주문$/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('원화 최대 출금액20,000원')
  await dialog.getByRole('button', { name: '동의하고 선물 주문' }).click()
  await page.getByRole('form', { name: '대회 선물 주문' }).getByRole('button', { name: '선물 주문 다시 보내기' }).click({ timeout: 10_000 })
  await expect.poll(() => f.posted.length).toBe(4)
  expect(f.previews).toHaveLength(1)
  expect(f.posted[0].body).toEqual({ ...f.previews[0], autoFx: { quoteId: 'q1', maxDebitAmount: '20000' } })
  expect(new Set(f.posted.map(item => JSON.stringify(item))).size).toBe(1)
})

test('limit funding needs a new confirmation after quote expiry and after cap rejection', async ({ page }) => {
  const options = { fx: true, expired: true, rejectCap: true }
  const f = await futures(page, options)
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격').fill('100')
  await page.getByRole('button', { name: /^(롱|숏) 주문$/ }).click()
  const dialog = page.getByRole('dialog'), confirm = dialog.getByRole('button', { name: '동의하고 선물 주문' })
  await expect(confirm).toBeDisabled()
  options.expired = false
  await dialog.getByRole('button', { name: '견적 다시 확인' }).click()
  await expect(dialog).toContainText('원화 최대 출금액20,000원')
  await confirm.click()
  await expect(dialog.getByRole('alert')).toContainText('한도')
  options.rejectCap = false
  await dialog.getByRole('button', { name: '견적 다시 확인' }).click()
  await expect(confirm).toBeEnabled()
  expect(f.posted).toHaveLength(1)
  await confirm.click()
  await expect.poll(() => f.posted.length).toBe(2)
  expect(f.previews[0].clientKey).toBe(f.previews[1].clientKey)
  expect(f.previews[2].clientKey).not.toBe(f.previews[0].clientKey)
  expect(f.posted[1].body).toEqual({ ...f.previews[2], autoFx: { quoteId: 'q3', maxDebitAmount: '20000' } })
})

test('market close-only preview cannot authorize KRW conversion', async ({ page }) => {
  const f = await futures(page, { fx: true, offsetOnly: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: /^(롱|숏) 주문$/ }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: '동의하고 선물 주문' })).toBeDisabled()
  expect(f.posted).toEqual([])
})

test('live performance applies spot and short price moves before polling or ranking, then reconciles', async ({ page }) => {
  await page.clock.install()
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const stream = await controlDomesticKrwStream(page)
  let base = '100000000', shortExitPrice = '120000', reads = 0
  await page.route('**/net-liquidation', route => {
    reads++
    const leg = { marketId: 'binance-samsung', currency: 'KRW', quantity: '3', exitFee: '0', exitPrice: '60000', netProceeds: '180000' }
    return route.fulfill({ json: { competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW',
      evaluatedAt: new Date().toISOString(), valuation: { status: 'available', equityKrw: base, currencies: [],
        exits: [{ ...leg, kind: 'spot', exitSide: 'sell' }, { ...leg, kind: 'perpetual', marketId: 'hl-smsn', executionInstrumentId: 'hyperliquid:xyz:SMSN', exitSide: 'buy', quantity: '1', exitPrice: shortExitPrice }] } } })
  })
  await page.goto('/competitions/trade?contest=' + contestId)
  const metrics = page.locator('.arena-equity')
  const instrument = arenaProduct.instrumentId, source = 'hyperliquid:xyz:SMSN'
  await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument }))
  await expect.poll(() => reads).toBe(1)
  await expect(metrics).toContainText('100,000,000원')
  async function tick(value: string, initial = false) {
    const now = await page.evaluate(() => Date.now())
    await stream.send(initial ? 'snapshot' : 'quotes', { items: [{ instrumentId: instrument, sourceInstrument: source,
      state: 'available', value, asOf: new Date(now).toISOString(), fxObservedAt: new Date(now - 1000).toISOString(),
      expiresAt: new Date(now + 29000).toISOString() }], bars: { [source]: [] } }, instrument)
    await expect(page.locator('.terminal-current-quote [data-price-value]').first()).toHaveAttribute('data-price-value', value)
  }
  await tick('60000', true)
  await expect(metrics).toContainText('100,060,000원')
  await expect(metrics).toContainText('+0.06%')
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await tick('60200')
  await expect(metrics).toContainText('100,060,400원')
  await expect(metrics).toContainText('+0.06%')
  await tick('59900')
  await expect(metrics).toContainText('100,059,800원')
  await expect(metrics).toContainText('+0.06%')
  expect(reads).toBe(1)
  // The next server equity already includes 59,100 won of the short gain.
  base = '100059100'
  shortExitPrice = '60900'
  await page.clock.fastForward(15001)
  await expect(metrics).toContainText('100,060,100원')
  await tick('60000')
  await expect(metrics).toContainText('100,060,300원')
  await stream.send('quotes', { items: [{ instrumentId: instrument, sourceInstrument: source, state: 'unavailable', displayInvalidated: true }] }, instrument)
  await expect(metrics).toContainText('100,059,100원')
})
