import { requiredFixture } from './required-fixture'
import { test, expect, type Page } from '@playwright/test'
import { arenaFixture, arenaSession, arenaProduct, arenaAccount, contestId } from './arena-fixture'

async function trading(page: Page, options: { lost?: boolean; shortfall?: boolean; closed?: boolean; unavailable?: boolean; before?: (page: Page) => Promise<void> } = {}) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const posted: Record<string, unknown>[] = [], markets: Record<string, unknown>[] = [], limits: Record<string, unknown>[] = []
  // A lost order fails the first try and both quiet resends, so the member's own retry is what lands.
  let lost = options.lost ? 3 : 0, reserved = '1.2', cancelled = 0
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname, method = r.method()
    if (!p.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (p.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, tradingEnabled: !options.closed, balances: [{ currency: 'USDT', availableCash: '100000', reservedCash: '0', isolatedMargin: '0' }] } })
    const position = { ...arenaProduct, productRuleId: arenaProduct.id, quantity: '2', reservedQuantity: reserved, availableQuantity: reserved === '0' ? '2' : '0.8' }
    if (p.endsWith('/spot-positions/rule1')) return route.fulfill({ json: position })
    if (p.endsWith('/spot-positions')) return route.fulfill({ json: { items: [position], nextCursor: null } })
    if (p.endsWith('/fx-quotes')) return route.fulfill({ status: 404, json: { code: 'CURRENT_FX_QUOTE_UNAVAILABLE' } })
    if (p.endsWith('/funding-preview')) return route.fulfill(options.unavailable ? { status: 409, json: { code: 'SOURCE_POLICY_UNRESOLVED' } } : { json: { productRuleId: arenaProduct.id, requestedQuantity: r.postDataJSON().quantity, currency: 'USDT', estimatedFilledQuantity: '0.5', unfilledQuantity: '0.5', cashAmount: '50010', availableAmount: '100000', shortfall: options.shortfall ? '10' : '0', sourceAt: new Date().toISOString() } })
    if (p.endsWith('/spot-orders')) {
      if (method === 'GET') return route.fulfill({ json: { items: markets, nextCursor: null } })
      const body = r.postDataJSON(); posted.push(body)
      expect(r.headers().authorization).toMatch(/^Bearer /)
      if (!markets.length) markets.push({ ...body, id: 'ioc1', requestedQuantity: body.quantity, filledQuantity: '0.5', cancelledQuantity: '0.5', currency: 'USDT', price: '100000', status: 'partially_filled', reason: 'LIQUIDITY_EXHAUSTED', createdAt: new Date().toISOString() })
      if (lost > 0) { lost--; return route.abort('failed') }
      return route.fulfill({ json: markets[0] })
    }
    if (p.endsWith('/spot-limit-orders')) {
      if (method === 'GET') return route.fulfill({ json: limits })
      const body = r.postDataJSON(); posted.push(body)
      limits.push({ ...body, id: 'limit1', sequence: 1, side: 'SELL', remainingQuantity: body.quantity, filledQuantity: '0', cancelledQuantity: '0', currency: 'USDT', status: 'open', createdAt: new Date().toISOString() })
      return route.fulfill({ json: limits[0] })
    }
    if (p.endsWith('/spot-limit-orders/limit1/cancel')) { cancelled++; expect(r.postData()).toBeNull(); reserved = '0'; limits[0] = { ...limits[0], remainingQuantity: '0', cancelledQuantity: limits[0].quantity, status: 'cancelled' }; return route.fulfill({ json: limits[0] }) }
    return route.fallback()
  })
  await options.before?.(page)
  await page.goto(`/competitions/trade?contest=${contestId}`)
  await expect(page.getByRole('form', { name: '대회 일반매매 주문' })).toBeVisible()
  return { posted, limits, cancelled: () => cancelled }
}

test('IOC partial fill recovers a lost response with identical body after reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const f = await trading(page, { lost: true })
  await expect(page.getByRole('button', { name: '지정가', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await expect(page.getByLabel(/최대 매수가|최소 매도가/)).toHaveCount(0)
  await page.getByRole('button', { name: '매수', exact: true }).click()
  await expect(page.getByLabel(/최대 매수가|최소 매도가/)).toHaveCount(0)
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('시장가 (잔량 취소)'); await expect(dialog).toContainText('예상 체결0.5'); await expect(dialog).toContainText('미체결 예상0.5')
  await dialog.getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('button', { name: '매수 주문 다시 보내기' })).toBeVisible({ timeout: 10_000 })
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: '매수 주문 다시 보내기' }).click()
  await expect(page.getByRole('button', { name: '매수 주문 다시 보내기' })).toHaveCount(0)
  await expect(page.getByRole('form')).not.toContainText('접수 결과')
  expect(f.posted).toHaveLength(4); expect(new Set(f.posted.map(body => JSON.stringify(body))).size).toBe(1)
  expect(f.posted[0]).toMatchObject({ mode: 'simulation', type: 'market', timeInForce: 'IOC', side: 'buy', quantity: '1' })
  expect(f.posted[0]).not.toHaveProperty('worstPrice')
  expect(f.posted[0]).not.toHaveProperty('expiresAt')
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('orne:arena:pending:')))).toEqual([])
  expect(errors).toEqual([])
})

test('live member socket places and cancels Arena orders over the websocket and rereads on financial notices', async ({ page }) => {
  type Frame = { type: string; id?: string; token?: string; topics?: string[]; scope?: string; kind?: string; competitionId?: string; orderId?: string; order?: Record<string, string> }
  const frames: Frame[] = []
  let send: (frame: unknown) => void = () => {}, accountReads = 0
  let limits: Record<string, unknown>[] = []
  const f = await trading(page, { before: async p => {
    await p.route('https://api.orne.test/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, capabilities: { arenaEntryExits: 1, privateSocket: 1, socketOrders: 1, arenaSocketOrders: 1 } } }))
    await p.route(url => url.pathname.endsWith(`/me/competitions/${contestId}/account`), route => { accountReads++; return route.fallback() })
    await p.routeWebSocket(/\/api\/v1\/ws$/, ws => {
      send = frame => ws.send(JSON.stringify(frame))
      send({ v: 1, type: 'hello', seq: 1, data: {} })
      ws.onMessage(raw => {
        const frame = JSON.parse(String(raw)) as Frame
        frames.push(frame)
        if (frame.type === 'order.place' && frame.order) {
          const order = { ...frame.order, id: 'limit1', sequence: 1, side: 'SELL', remainingQuantity: frame.order.quantity, filledQuantity: '0', cancelledQuantity: '0', currency: 'USDT', status: 'open', createdAt: new Date().toISOString() }
          limits.push(order)
          return send({ v: 1, type: 'order.ack', re: frame.id, data: order })
        }
        if (frame.type === 'order.cancel') {
          limits[0] = { ...limits[0], remainingQuantity: '0', cancelledQuantity: limits[0].quantity, status: 'cancelled' }
          return send({ v: 1, type: 'order.ack', re: frame.id, data: limits[0] })
        }
        if (frame.type !== 'logout') send({ v: 1, type: 'ok', re: frame.id, op: frame.type })
      })
    })
  } })
  limits = f.limits
  await expect.poll(() => frames.map(frame => frame.type)).toEqual(['auth', 'private.subscribe'])
  expect(frames[0].token?.length).toBeGreaterThan(10)
  expect(frames[1].topics).toEqual([`arena:${contestId}`])
  const form = page.getByRole('form', { name: '대회 일반매매 주문' })
  await form.getByRole('button', { name: '매도', exact: true }).click(); await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격 (USDT)').fill('110000')
  await page.getByLabel('수량', { exact: true }).fill('0.5')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(frames.find(frame => frame.type === 'order.place')).toMatchObject({ scope: 'arena', kind: 'spot-limit', competitionId: contestId, order: { timeInForce: 'GTC', side: 'sell', quantity: '0.5', limitPrice: '110000', mode: 'simulation' } })
  expect(frames.find(frame => frame.type === 'order.place')?.order?.clientKey).toMatch(/^[0-9a-f-]{36}$/)
  // The REST order routes stay unused while the socket is signed in.
  expect(f.posted).toHaveLength(0)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect(page.getByRole('button', { name: '주문 취소', exact: true })).toHaveCount(0)
  expect(frames.find(frame => frame.type === 'order.cancel')).toMatchObject({ scope: 'arena', kind: 'spot-limit', competitionId: contestId, orderId: 'limit1' })
  expect(f.cancelled()).toBe(0)
  const before = accountReads
  send({ v: 1, type: 'private', topic: `arena:${contestId}`, event: 'financial', kind: 'spot' })
  await expect.poll(() => accountReads).toBeGreaterThan(before)
  // Another competition's topic never refreshes this screen (reads settle first).
  await page.waitForTimeout(1000)
  const after = accountReads
  send({ v: 1, type: 'private', topic: 'arena:d0000000-0000-0000-0000-000000000009', event: 'financial', kind: 'spot' })
  await page.waitForTimeout(1000)
  expect(accountReads).toBe(after)
})

test('IOC sell uses quantity without a user price floor', async ({ page }) => {
  const f = await trading(page)
  await page.route('**/spot-preview?**', route => route.fulfill({ json: {
    currency: 'USDT', cashAmount: '50000', estimatedFilledQuantity: '0.5',
    unfilledQuantity: '0', sourceAt: new Date().toISOString(),
  } }))
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await expect(page.getByLabel(/최대 매수가|최소 매도가/)).toHaveCount(0)
  await page.getByLabel('수량', { exact: true }).fill('0.5')
  await page.getByRole('button', { name: '매도 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('form')).not.toContainText('접수 결과')
  expect(f.posted[0]).toMatchObject({ side: 'sell', timeInForce: 'IOC', quantity: '0.5' })
  expect(f.posted[0]).not.toHaveProperty('worstPrice')
  expect(f.posted[0]).not.toHaveProperty('expiresAt')
})

test('GTC sell honors available quantity and cancellation refreshes the reservation', async ({ page }) => {
  const f = await trading(page)
  const form = page.getByRole('form', { name: '대회 일반매매 주문' })
  await form.getByRole('button', { name: '매도', exact: true }).click(); await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격 (USDT)').fill('110000.123456789')
  await expect(form.getByRole('button', { name: '매도 주문' })).toBeDisabled()
  await page.getByLabel('수량', { exact: true }).fill('0.5')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(form).not.toContainText('접수 결과')
  expect(f.posted[0]).toMatchObject({ timeInForce: 'GTC', side: 'sell', quantity: '0.5', limitPrice: '110000.123456789' })
  expect(f.posted[0]).not.toHaveProperty('type')
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect(form).toContainText(/매도 가능\s*2주/)
  expect(f.cancelled()).toBe(1)
  await expect(page.getByRole('button', { name: '주문 취소', exact: true })).toHaveCount(0)
  await page.screenshot({ path: '/tmp/orne-arena-trading.png', fullPage: true, animations: 'disabled' })
})

test('insufficient quote currency does not silently exchange or submit an order', async ({ page }) => {
  const f = await trading(page, { shortfall: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('사용할 수 있는 환율 견적이 없습니다')
  await expect(page.getByRole('dialog').getByRole('button', { name: '주문', exact: true })).toBeDisabled()
  expect(f.posted).toEqual([])
})

test('source policy failure keeps the order unsubmitted and holdings still visible', async ({ page }) => {
  const f = await trading(page, { unavailable: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('모의매매가 아직 활성화되지 않았습니다')
  const holding = page.getByRole('region', { name: '보유 종목', exact: true }).getByRole('row', { name: /삼성전자/ })
  await expect(holding.getByRole('cell').last()).toHaveText('0.8주')
  await expect(page.getByRole('dialog')).toHaveCount(0); expect(f.posted).toEqual([])
})

test('closed trading account cannot open a new order review', async ({ page }) => {
  const f = await trading(page, { closed: true })
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  expect(f.posted).toEqual([])
})

async function executionDetailFixture(page: Page) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const base = { id: 'execution-buy', code: 'BTCUSDT', side: 'buy', quantity: '0.123456789123456789', currency: 'USDT', unit: 'contract', price: '101.123456789123456789', grossAmount: '12.484377665142508712', feeAmount: '0.001872656649771376', cashAmount: '12.486250321792280088', executedAt: '2026-11-06T01:00:00Z', marketId: 'binance:BTCUSDT', bid: '100.123456789123456789', ask: '101.123456789123456789', sourceAt: '2026-11-06T00:59:59Z', receivedAt: '2026-11-06T00:59:59.100Z', reportingCurrency: 'KRW', reportingRate: '1388.123456789123456789' }
  const sale = { ...base, id: 'execution-sell', side: 'sell', marketId: 'binance-samsung', unit: 'quoted_contract_unit', currency: 'KRW', quantity: '6', price: '183451.41', grossAmount: '1100708', cashAmount: '1100708', feeAmount: '0', reportingRate: '1' }
  const requests: string[] = []; let fail = false, writes = 0
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const r = route.request(), p = new URL(r.url()).pathname
    if (r.method() !== 'GET' && r.method() !== 'OPTIONS') writes++
    if (p.endsWith('/spot-orders')) return route.fulfill({ json: { items: [base, sale].map(e => ({
      id: 'order-' + e.id, executionId: e.id, productRuleId: 'rule1', side: e.side, requestedQuantity: e.quantity,
      filledQuantity: e.quantity, cancelledQuantity: '0', currency: e.currency, status: 'filled', createdAt: e.executedAt,
    })), nextCursor: null } })
    if (!p.includes(`/me/competitions/${contestId}/spot-executions`)) return route.fallback()
    expect(r.headers().authorization).toMatch(/^Bearer /)
    if (p.endsWith('/spot-executions')) return route.fulfill({ json: { items: [base, sale], nextCursor: null } })
    requests.push(p)
    return route.fulfill(fail ? { status: 503, json: { code: 'TEMPORARY_FAILURE' } } : { json: p.endsWith('/execution-sell') ? sale : base })
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.getByRole('button', { name: '상세보기', exact: true })).toHaveCount(2)
  return { requests, base, sale, fail: (v: boolean) => { fail = v }, writes: () => writes }
}

test('spot execution detail loads on demand and preserves exact cash, fees and captured FX', async ({ page }) => {
  const f = await executionDetailFixture(page)
  expect(f.requests).toEqual([])
  await page.getByRole('button', { name: '상세보기', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: /매[수도] 상세$/ })
  await expect(dialog).toContainText('출금액' + f.base.cashAmount)
  await expect(dialog).toContainText('수수료' + f.base.feeAmount)
  await expect(dialog.getByTitle(f.base.reportingRate)).toHaveText('1 USDT = 1,388.1235원')
  await expect(dialog.getByTitle(f.base.quantity)).toContainText('0.1234')
  expect(f.requests).toEqual([`/api/v1/me/competitions/${contestId}/spot-executions/execution-buy`])
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '상세보기', exact: true }).last().click()
  await expect(dialog).toContainText('입금액1,100,708원')
  await expect(dialog).toContainText('체결 수량6주')
  await expect(dialog).toContainText('체결가183,451원')
  await expect(dialog).not.toContainText(/quoted_contract_unit|평가환율|당시 환율|수수료|취소 수량|기록 새로고침|체결 기준 호가/)
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(f.writes()).toBe(0)
})

test('spot execution reload failure clears old figures and permits read-only retry', async ({ page }) => {
  const f = await executionDetailFixture(page)
  f.fail(true)
  await page.getByRole('button', { name: '상세보기', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog).not.toContainText(f.base.cashAmount)
  f.fail(false)
  await dialog.getByRole('button', { name: '체결 다시 확인' }).click()
  await expect(dialog).toContainText(f.base.cashAmount)
  expect(f.writes()).toBe(0)
})

test('frozen price filters reject invalid limit prices and exempt reducing orders', async ({ page }) => {
  await trading(page)
  await page.route('https://api.orne.test/api/v1/**/spot-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, priceTick: '0.05', minNotional: '50' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('0.1')
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100.01')
  await expect(page.getByRole('alert')).toContainText('0.05 단위')
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('alert')).toContainText('최소 주문금액은 50')
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await expect(page.getByRole('button', { name: '매도 주문', exact: true })).toBeEnabled()
})

test('quantity limits distinguish market maximum from limit maximum', async ({ page }) => {
  await trading(page)
  await page.route('https://api.orne.test/api/v1/**/spot-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, minQuantity: '0.5', marketMinQuantity: '1', marketMaxQuantity: '2' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('3')
  await expect(page.getByRole('alert')).toContainText('시장가 최대 주문 수량은 2')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  await expect(page.getByLabel('수량', { exact: true })).toHaveValue('3')
})

test('Arena keeps stocks in both lists and offers silver and copper only in futures', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const bitcoin = { ...arenaProduct, id: 'btc-rule', code: 'BTCUSDT', assetId: 'btc', marketId: 'binance-btc', instrumentId: 'binance:BTCUSDT' }
  const commodity = (symbol: string) => ({ ...arenaProduct, id: symbol, code: `${symbol.toUpperCase()}USDT`, assetId: symbol, marketId: `binance-${symbol}`, instrumentId: `binance:${symbol.toUpperCase()}USDT` })
  const metals = ['xag', 'copper'].map(symbol => ({ ...commodity(symbol), assetCategory: 'commodity', currency: 'USD' }))
  await page.route('https://api.orne.test/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/spot-products') || path.endsWith('/leverage-products')) return route.fulfill({ json: { items: [bitcoin, commodity('eth'), commodity('sol'), commodity('xrp'), commodity('unknowncoin'), commodity('iwm'), commodity('cl'), commodity('xau'), commodity('paxg'), commodity('bz'), commodity('natgas'), ...metals, arenaProduct], nextCursor: null } })
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  for (const mode of ['일반 매매', '선물 매매']) {
    await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: mode }).click()
    const list = page.locator('.terminal-instruments')
    const futures = mode === '선물 매매'
    await expect(list.locator('li')).toHaveCount(futures ? 3 : 1)
    await expect(list).not.toContainText('BTC')
    await expect(list).not.toContainText('IWM')
    await expect(list.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true')
    await expect(list.locator('.terminal-instrument-heading strong')).toHaveText(futures ? ['삼성전자', '은', '구리'] : ['삼성전자'])
    await expect(list.locator('.terminal-instrument-heading small')).toHaveText(futures ? ['SAMSUNG', 'XAG', 'COPPER'] : ['SAMSUNG'])
    await expect(list.locator('.terminal-instrument-heading small').first()).toHaveCSS('color', 'rgb(137, 148, 157)')
    await expect(page.locator('.terminal-quote h2')).toHaveText('삼성전자')
    if (futures) {
      for (const [name, unit] of [['은', '1트로이온스'], ['구리', '1파운드']]) {
        await list.getByText(name, { exact: true }).click()
        await expect(page.locator('.terminal-quote h2')).toHaveText(name)
        await expect(page.getByRole('form', { name: '대회 선물 주문' })).toContainText('1계약' + unit)
      }
    }
  }
})

test('held Arena energy is sell only and preserves cancellation', async ({ page }) => {
  const f = await trading(page)
  const energy = { ...arenaProduct, code: 'CLUSDT', assetId: 'cl', marketId: 'binance-cl', instrumentId: 'binance:CLUSDT' }
  await page.route('https://api.orne.test/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/spot-products')) return route.fulfill({ json: { items: [energy], nextCursor: null } })
    const position = { ...energy, productRuleId: energy.id, quantity: '2', reservedQuantity: '1.2', availableQuantity: '0.8' }
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: [position], nextCursor: null } })
    if (path.endsWith('/spot-positions/rule1')) return route.fulfill({ json: position })
    return route.fallback()
  })
  await page.reload()
  const form = page.getByRole('form', { name: '대회 일반매매 주문' })
  await expect(page.locator('.terminal-instruments')).toContainText('매도 전용')
  await expect(form.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await form.getByLabel(/주문가격/).fill('100')
  await form.getByLabel('수량', { exact: true }).fill('0.5')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0]).toMatchObject({ productRuleId: energy.id, side: 'sell', quantity: '0.5' })
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect.poll(f.cancelled).toBe(1)
  await page.getByRole('tab', { name: '보유 종목' }).click()
  const holding = page.getByRole('region', { name: '보유 종목', exact: true }).getByRole('row', { name: /WTI 원유/ })
  await expect(holding.getByRole('cell').last()).toHaveText('0.8계약')
})

test('held crypto opens a sell-only ticket from holdings using its verified owner rule', async ({ page }) => {
  const f = await trading(page)
  const coin = { ...arenaProduct, id: 'eth-rule', assetId: 'eth', code: 'ETHUSDT', instrumentId: 'binance:ETHUSDT', marketId: 'binance-eth' }
  const position = { ...coin, productRuleId: coin.id, quantity: '1', reservedQuantity: '0', availableQuantity: '1' }
  let lookups = 0
  let held = true
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const u = new URL(route.request().url())
    if (u.pathname.endsWith('/spot-products')) {
      expect(u.searchParams.get('limit')).not.toBe('100')
      return route.fulfill({ json: { items: [arenaProduct], nextCursor: null } })
    }
    if (u.pathname.endsWith('/spot-positions/eth-rule/product')) {
      expect(route.request().headers().authorization).toMatch(/^Bearer /)
      lookups++
      return route.fulfill({ json: lookups === 1 ? { ...coin, instrumentId: arenaProduct.instrumentId } : coin })
    }
    if (u.pathname.endsWith('/spot-positions')) return route.fulfill({ json: { items: held ? [position] : [], nextCursor: null } })
    if (u.pathname.endsWith('/spot-positions/eth-rule')) return route.fulfill({ json: position })
    return route.fallback()
  })
  await page.reload()
  const ticket = page.getByRole('form', { name: '대회 일반매매 주문' })
  const holding = page.getByRole('region', { name: '보유 종목', exact: true })
  await expect(holding).toContainText('매도 전용')
  expect(lookups).toBe(0)
  await holding.getByRole('button', { name: /매도$/ }).click()
  await expect(page.getByRole('alert').filter({ hasText: '보유 종목의 주문 조건' })).toBeVisible()
  await expect(ticket.getByRole('button', { name: '매수 주문' })).toBeDisabled()
  await page.getByRole('alert').getByRole('button', { name: '다시 확인' }).click()
  await expect(ticket.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
  await expect(page.locator('.terminal-instruments li')).toHaveCount(1)
  await expect.poll(() => lookups).toBe(2)
  await expect(ticket.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await ticket.getByLabel(/주문가격/).fill('100')
  await ticket.getByRole('button', { name: '매도 주문' }).click()
  held = false
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0]).toMatchObject({ productRuleId: coin.id, side: 'sell' })
  await expect(holding).toContainText('보유 종목이 없습니다')
  await expect(page.locator('.terminal-instruments li button').first()).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect.poll(f.cancelled).toBe(1)
})

test('Arena uses the trading layout at mobile and desktop widths and shares one private standing across modes', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const rankingReads: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/leaderboard')) rankingReads.push(request.url())
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const mode of ['일반 매매', '선물 매매']) {
      await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: mode }).click()
      const workspace = page.locator('.terminal-workspace')
      await expect(workspace.getByRole('form', { name: mode === '일반 매매' ? '대회 일반매매 주문' : '대회 선물 주문' })).toBeVisible()
      await expect(workspace.getByLabel('선택한 종목 차트')).toBeVisible()
      const list = requiredFixture(await workspace.locator('aside').boundingBox())
      const chart = requiredFixture(await workspace.getByLabel('선택한 종목 차트').boundingBox())
      const order = requiredFixture(await workspace.locator('form.terminal-ticket').boundingBox())
      expect(list && chart && order).toBeTruthy()
      if (mode === '선물 매매') {
        const ticket = workspace.getByRole('form', { name: '대회 선물 주문' })
        const heading = ticket.locator('.terminal-ticket-heading')
        await expect(heading.getByRole('heading', { name: '주문', exact: true })).toBeVisible()
        await expect(heading.getByRole('combobox', { name: '레버리지' })).toBeVisible()
        await expect(ticket.getByLabel('주문가격', { exact: true })).toBeVisible()
        await expect(ticket.getByLabel('수량', { exact: true })).toBeVisible()
        expect(await ticket.evaluate(el => [el, ...el.querySelectorAll('*')].some(node =>
          /^(auto|scroll|hidden|clip)$/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1
        ))).toBe(false)
      }
      if (width >= 1024) {
        expect(list.width).toBe(260)
        expect(order.width).toBe(304)
        expect(order.x).toBeGreaterThan(chart.x)
      } else {
        expect(chart.y).toBeGreaterThanOrEqual(list.y + list.height - 1)
        expect(order.y).toBeGreaterThanOrEqual(chart.y + chart.height - 1)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await expect(page.getByRole('link', { name: 'Arena 메인' })).toHaveAttribute('href', `/competitions?contest=${contestId}`)
      await expect(page.getByRole('button', { name: '지정가', exact: true })).toHaveAttribute('aria-pressed', 'true')
    }
  }
  expect(rankingReads).toEqual([`https://api.orne.test/api/v1/me/competitions/${contestId}/leaderboard?limit=1`])
})

test('holding valuations use the chart quote, remaining spot basis and short margin', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const item = { ...arenaProduct, currency: 'USD', code: 'TSLAUSDT', marketId: 'binance-tsla',
    assetId: 'tsla', instrumentId: 'binance:TSLAUSDT', assetCategory: 'equity' }
  const row = { productRuleId: item.id, quantity: '2', currency: 'USD' }
  for (const path of ['spot-products', 'leverage-products']) {
    await page.route('**/' + path + '?**', route => route.fulfill({ json: { items: [item], nextCursor: null } }))
  }
  await page.route('**/spot-positions?**', route => route.fulfill({ json: { items: [{
    ...item, ...row, reservedQuantity: '0', availableQuantity: '2',
  }], nextCursor: null } }))
  await page.route('**/leverage-positions?**', route => route.fulfill({ json: { items: [{
    ...row, marginId: 'margin1', side: 'short', entryNotional: '200', averageEntryPrice: '100', contributedMargin: '50',
  }], nextCursor: null } }))
  await page.route('**/spot-executions?**', route => {
    const after = Number(new URL(route.request().url()).searchParams.get('after'))
    const items = after === 0 ? [{ ...row, sequence: 1, quantity: '3', side: 'buy', cashAmount: '300' }]
      : after === 1 ? [{ ...row, sequence: 2, quantity: '1', side: 'sell', cashAmount: '150' }] : []
    return route.fulfill({ json: { items, nextCursor: after === 0 ? 1 : null } })
  })
  await page.route('**/instruments/reference-prices?**', route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item')
    return route.fulfill({ json: { items: keys.map(key => ({ key, currency: key.split('|')[1],
      value: '110', status: 'single_market', reasons: [], asOf: new Date().toISOString() })) } })
  })
  await page.goto('/competitions/trade?contest=' + contestId)
  const chart = page.locator('.terminal-current-quote [data-price-value]').first()
  const table = page.locator('.activity-holding-table')
  await expect(chart).toHaveAttribute('data-price-value', '110')
  await expect(table.getByRole('cell', { name: '$110.00', exact: true })).toBeVisible()
  await expect(table).toContainText('+$20.00+10.00%')
  await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매' }).click()
  await expect(chart).toHaveAttribute('data-price-value', '110')
  await expect(table.getByRole('cell', { name: '$110.00', exact: true })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: '포지션 규모' })).toBeVisible()
  await expect(table.getByRole('cell', { name: '$220.00', exact: true })).toBeVisible()
  await expect(table).toContainText('-$20.00-40.00%')
})

test('offscreen dollar holding reprices with valuation FX until that FX expires', async ({ page }) => {
  await page.clock.install()
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const now = Date.now()
  await page.route('**/net-liquidation', route => route.fulfill({ json: {
    competitionId: contestId, reportingCurrency: 'KRW', competitionStatus: 'running', evaluatedAt: new Date(now - 1000).toISOString(),
    valuation: { status: 'available', equityKrw: '100000000', exits: [
      { marketId: 'binance-tsla', currency: 'USD', quantity: '2', exitPrice: '100', exitFee: '0.2',
        netProceeds: '199.8', kind: 'spot', exitSide: 'sell' },
    ], currencies: [{ currency: 'USD', fxRate: '1400', fxFeeRate: '0', fxExpiresAt: new Date(now + 10000).toISOString() }] },
  } }))
  let price = '100'
  const packet = (url: string) => ({ full: true, items: new URL(url).searchParams.getAll('item').map(key => ({
    key, currency: key.split('|')[1], value: price, asOf: new Date(now - (price === '100' ? 1500 : 500)).toISOString(),
    status: 'single_market', reasons: [],
  })) })
  let ready = false, release!: () => void
  const change = new Promise<void>(resolve => { release = resolve })
  await page.route('**/instruments/reference-prices?**', route => route.fulfill({ json: packet(route.request().url()) }))
  // Live rows arrive on the tab websocket once it subscribes the holding's key.
  await page.route(url => url.pathname === '/api/v1/site-status', route => route.fulfill({ json: {
    value: null, status: 'unavailable', reasons: [], items: [], nextBefore: null, capabilities: { unifiedStream: 1, streamSocket: 1 },
  } }))
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    let seq = 0
    ws.onMessage(message => {
      const request = JSON.parse(String(message)) as { type: string; id: string; items?: string[] }
      if (request.type !== 'subscribe' && request.type !== 'unsubscribe') return
      ws.send(JSON.stringify({ v: 1, type: 'ack', re: request.id }))
      const keys = (request.items ?? []).filter(key => key.includes('TSLA'))
      if (request.type !== 'subscribe' || !keys.length) return
      ready = true
      void change.then(() => ws.send(JSON.stringify({ v: 1, type: 'quotes', seq: ++seq, data: { v: 1,
        items: packet('https://api.orne.test/?' + keys.map(key => 'item=' + encodeURIComponent(key)).join('&')).items.map(row => ({ key: row.key, row })) } })))
    })
    ws.send(JSON.stringify({ v: 1, type: 'hello', seq: ++seq, data: { v: 1, id: 'arena-offscreen-socket', limits: { items: 64, views: 8 } } }))
  })
  await page.goto('/competitions/trade?contest=' + contestId)
  const metrics = page.locator('.arena-equity')
  await expect(metrics).toContainText('100,000,000원')
  await expect.poll(() => ready).toBe(true)
  await expect(metrics.getByTitle(/실시간 가격 변동/)).toBeVisible()
  price = '105'
  release()
  await expect(metrics).toContainText('100,013,986원')
  await page.clock.fastForward(10001)
  await expect(metrics).toContainText('100,000,000원')
})
