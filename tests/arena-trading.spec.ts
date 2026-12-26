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
    if (p.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, tradingEnabled: !options.closed, balances: [{ currency: 'USDT', availableCash: '100000', reservedCash: '0' }] } })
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
  await page.goto(`/arena/trade?contest=${contestId}`)
  await expect(page.getByRole('form', { name: '대회 주문' })).toBeVisible()
  return { posted, limits, cancelled: () => cancelled }
}

test('IOC partial fill recovers a lost response with identical body after reload', { tag: '@smoke' }, async ({ page }) => {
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
  await expect(dialog.getByRole('heading')).toHaveText('삼성전자 1주를 시장가로 매수할까요?'); await expect(dialog).toContainText('체결되지 않은 수량은 취소돼요.'); await expect(dialog).toContainText('예상 체결0.5'); await expect(dialog).toContainText('미체결 예상0.5')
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

test('a halted instrument refuses a reservation once while an open order can still be cancelled', async ({ page }) => {
  let halted = false, refused = 0
  const f = await trading(page, { before: async p => {
    await p.route(`**/me/competitions/${contestId}/spot-limit-orders`, route => {
      if (!halted || route.request().method() !== 'POST') return route.fallback()
      refused++
      return route.fulfill({ status: 409, json: { code: 'MARKET_HALTED' } })
    })
  } })
  const ticket = page.getByRole('form', { name: '대회 주문' })
  const place = async () => {
    await ticket.getByLabel('주문 가격 (USDT)').fill('110000')
    await ticket.getByRole('button', { name: '매도 주문', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  }
  await ticket.getByRole('button', { name: '매도', exact: true }).click()
  await ticket.getByRole('button', { name: '지정가', exact: true }).click()
  await ticket.getByRole('button', { name: '전량', exact: true }).click()
  await place()
  await expect.poll(() => f.posted.length).toBe(1)
  halted = true
  await ticket.getByRole('button', { name: '전량', exact: true }).click()
  await place()
  await expect(page.getByRole('alert')).toHaveText('지금은 거래가 정지된 종목이에요. 걸어 둔 주문은 취소할 수 있어요.')
  await page.waitForTimeout(1500)
  expect(refused).toBe(1)
  await expect(page.getByRole('button', { name: /다시 보내기/ })).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('orne:arena:pending:')))).toEqual([])
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await page.getByRole('button', { name: '주문 취소' }).click()
  await expect.poll(f.cancelled).toBe(1)
})

test('live member socket places and cancels Arena orders over the websocket and rereads on financial notices', async ({ page }) => {
  type Frame = { type: string; id?: string; token?: string; topics?: string[]; scope?: string; kind?: string; competitionId?: string; orderId?: string; order?: Record<string, string> }
  const frames: Frame[] = []
  let send: (frame: unknown) => void = () => {}, accountReads = 0
  let limits: Record<string, unknown>[] = []
  const f = await trading(page, { before: async p => {
    await p.route('https://api.orne.test/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, capabilities: { privateSocket: 1, socketOrders: 1, arenaSocketOrders: 1 } } }))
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
  const form = page.getByRole('form', { name: '대회 주문' })
  await form.getByRole('button', { name: '매도', exact: true }).click(); await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문 가격 (USDT)').fill('110000')
  await page.getByRole('button', { name: '전량', exact: true }).click()
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(frames.find(frame => frame.type === 'order.place')).toMatchObject({ scope: 'arena', kind: 'spot-limit', competitionId: contestId, order: { timeInForce: 'GTC', side: 'sell', quantity: '0.8', limitPrice: '110000', mode: 'simulation' } })
  expect(frames.find(frame => frame.type === 'order.place')?.order?.clientKey).toMatch(/^[0-9a-f-]{36}$/)
  // The REST order routes stay unused while the socket is signed in.
  expect(f.posted).toHaveLength(0)
  await page.getByRole('button', { name: '내역', exact: true }).click()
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
  await page.getByRole('button', { name: '전량', exact: true }).click()
  await page.getByRole('button', { name: '매도 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('form')).not.toContainText('접수 결과')
  expect(f.posted[0]).toMatchObject({ side: 'sell', timeInForce: 'IOC', quantity: '0.8' })
  expect(f.posted[0]).not.toHaveProperty('worstPrice')
  expect(f.posted[0]).not.toHaveProperty('expiresAt')
})

test('GTC sell honors available quantity and cancellation refreshes the reservation', async ({ page }) => {
  const f = await trading(page)
  const form = page.getByRole('form', { name: '대회 주문' })
  await form.getByRole('button', { name: '매도', exact: true }).click(); await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문 가격 (USDT)').fill('110000.123456789')
  await expect(form.getByRole('button', { name: '매도 주문' })).toBeDisabled()
  await page.getByRole('button', { name: '전량', exact: true }).click()
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(form).not.toContainText('접수 결과')
  expect(f.posted[0]).toMatchObject({ timeInForce: 'GTC', side: 'sell', quantity: '0.8', limitPrice: '110000.123456789' })
  expect(f.posted[0]).not.toHaveProperty('type')
  await page.getByRole('button', { name: '내역', exact: true }).click()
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
  await expect(page.getByRole('dialog')).toContainText('사용할 수 있는 환율 견적이 없어요')
  await expect(page.getByRole('dialog').getByRole('button', { name: '주문', exact: true })).toBeDisabled()
  expect(f.posted).toEqual([])
})

test('source policy failure keeps the order unsubmitted and holdings still visible', async ({ page }) => {
  const f = await trading(page, { unavailable: true })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('모의매매가 아직 활성화되지 않았어요')
  await expect(page.getByRole('region', { name: '보유 수익률' })).toContainText('삼성전자')
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await expect(page.getByRole('form', { name: '대회 주문' })).toContainText(/매도 가능\s*0.8주/)
  await expect(page.getByRole('dialog')).toHaveCount(0); expect(f.posted).toEqual([])
})

test('closed trading account cannot open a new order review', async ({ page }) => {
  const f = await trading(page, { closed: true })
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  expect(f.posted).toEqual([])
})

async function executionDetailFixture(page: Page, failing = false) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const base = { id: 'execution-buy', code: 'BTCUSDT', side: 'buy', quantity: '0.123456789123456789', currency: 'USDT', unit: 'contract', price: '101.123456789123456789', grossAmount: '12.484377665142508712', feeAmount: '0.001872656649771376', cashAmount: '12.486250321792280088', executedAt: '2026-11-06T01:00:00Z', marketId: 'binance:BTCUSDT', bid: '100.123456789123456789', ask: '101.123456789123456789', sourceAt: '2026-11-06T00:59:59Z', receivedAt: '2026-11-06T00:59:59.100Z', reportingCurrency: 'KRW', reportingRate: '1388.123456789123456789' }
  const sale = { ...base, id: 'execution-sell', side: 'sell', marketId: 'binance-samsung', unit: 'quoted_contract_unit', currency: 'KRW', quantity: '6', price: '183451.41', grossAmount: '1100708', cashAmount: '1100708', feeAmount: '0', reportingRate: '1' }
  const requests: string[] = []; let fail = failing, writes = 0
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
  await page.goto(`/arena/trade?contest=${contestId}`)
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await expect(page.getByRole('button', { name: /매[수도] 체결 상세$/ })).toHaveCount(2)
  return { requests, base, sale, fail: (v: boolean) => { fail = v }, writes: () => writes }
}

test('spot execution detail reuses what its row read and preserves exact cash, fees and captured FX', async ({ page }) => {
  const f = await executionDetailFixture(page)
  // Each row reads its own fill once for the amount it shows.
  const reads = ['execution-buy', 'execution-sell'].map(id => `/api/v1/me/competitions/${contestId}/spot-executions/${id}`)
  await expect(page.locator('.activity-records > li').getByText('체결 금액')).toHaveCount(2)
  await expect.poll(() => f.requests.length).toBe(2)
  expect([...f.requests].sort()).toEqual(reads)
  await page.getByRole('button', { name: /매[수도] 체결 상세$/ }).first().click()
  const dialog = page.getByRole('dialog', { name: /매[수도] 상세$/ })
  await expect(dialog).toContainText('출금액' + f.base.cashAmount)
  await expect(dialog).toContainText('수수료' + f.base.feeAmount)
  await expect(dialog.getByTitle(f.base.reportingRate)).toHaveText('1 USDT = 1,388.1235원')
  await expect(dialog.getByTitle(f.base.quantity)).toContainText('0.1234')
  expect([...f.requests].sort()).toEqual(reads)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  // The phone has its own first screen, which starts on the holdings.
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.getByRole('button', { name: /매[수도] 체결 상세$/ }).last().click()
  await expect(dialog).toContainText('입금액1,100,708원')
  await expect(dialog).toContainText('체결 수량6주')
  await expect(dialog).toContainText('체결가183,451원')
  await expect(dialog).not.toContainText(/quoted_contract_unit|평가환율|당시 환율|수수료|취소 수량|기록 새로고침|체결 기준 호가/)
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(f.writes()).toBe(0)
})

test('spot execution read failure shows no figures and permits read-only retry', async ({ page }) => {
  const f = await executionDetailFixture(page, true)
  await page.getByRole('button', { name: /매[수도] 체결 상세$/ }).first().click()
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
  await page.route('https://api.orne.test/api/v1/**/spot-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, priceTick: '0.05', minNotional: '200' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문 가격 (USDT)', { exact: true }).fill('100.01')
  await expect(page.getByRole('alert')).toContainText('0.05 단위')
  await page.getByLabel('주문 가격 (USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('alert')).toContainText('최소 주문금액 200 이상')
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await page.getByRole('button', { name: '전량', exact: true }).click()
  await expect(page.getByRole('button', { name: '매도 주문', exact: true })).toBeEnabled()
})

test('quantity limits distinguish market maximum from limit maximum', async ({ page }) => {
  await trading(page)
  await page.route('https://api.orne.test/api/v1/**/spot-products**', route => route.fulfill({ json: { items: [{ ...arenaProduct, minQuantity: '0.5', marketMinQuantity: '1', marketMaxQuantity: '2' }], nextCursor: null } }))
  await page.reload()
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('3')
  await expect(page.getByRole('alert')).toContainText('시장가 최대 주문 수량 2 이하')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문 가격 (USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  await expect(page.getByLabel('수량', { exact: true })).toHaveValue('3')
})

test('Arena lists stocks and leaves out coins, energy, fractional metals and the won futures sources', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const bitcoin = { ...arenaProduct, id: 'btc-rule', code: 'BTCUSDT', assetId: 'btc', marketId: 'binance-btc', instrumentId: 'binance:BTCUSDT' }
  const commodity = (symbol: string) => ({ ...arenaProduct, id: symbol, code: `${symbol.toUpperCase()}USDT`, assetId: symbol, marketId: `binance-${symbol}`, instrumentId: `binance:${symbol.toUpperCase()}USDT` })
  const metals = ['xag', 'copper'].map(symbol => ({ ...commodity(symbol), assetCategory: 'commodity', currency: 'USD' }))
  const won = [['smsn', 'SMSN'], ['skhx', 'SKHX'], ['hyundai', 'HYUNDAI']].map(([id, coin]) => ({
    ...arenaProduct, id: `hl-${id}`, code: `xyz:${coin}`, marketId: `hl-${id}`, assetCategory: 'equity', instrumentId: `hyperliquid:xyz:${coin}`, currency: 'KRW',
  }))
  await page.route('https://api.orne.test/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/spot-products')) return route.fulfill({ json: { items: [bitcoin, commodity('eth'), commodity('sol'), commodity('xrp'), commodity('unknowncoin'), commodity('iwm'), commodity('cl'), commodity('xau'), commodity('paxg'), commodity('bz'), commodity('natgas'), ...metals, ...won, arenaProduct], nextCursor: null } })
    return route.fallback()
  })
  await page.goto(`/arena/trade?contest=${contestId}`)
  const list = page.locator('.terminal-instruments')
  await expect(list.locator('li')).toHaveCount(1)
  await expect(list).not.toContainText('BTC')
  await expect(list).not.toContainText('IWM')
  await expect(list.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true')
  await expect(list.locator('.terminal-instrument-heading strong')).toHaveText(['삼성전자'])
  await expect(list.locator('.terminal-instrument-heading small')).toHaveText(['SAMSUNG'])
  await expect(list.locator('.terminal-instrument-heading small').first()).toHaveCSS('color', 'rgb(137, 148, 157)')
  await expect(page.locator('.terminal-quote h2')).toHaveText('삼성전자')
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
  const form = page.getByRole('form', { name: '대회 주문' })
  await expect(page.locator('.terminal-instruments')).toContainText('매도 전용')
  await expect(form.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await form.getByLabel(/주문 가격/).fill('100')
  await form.getByRole('button', { name: '전량', exact: true }).click()
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0]).toMatchObject({ productRuleId: energy.id, side: 'sell', quantity: '0.8' })
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect.poll(f.cancelled).toBe(1)
  await expect(page.getByRole('region', { name: '보유 수익률' })).toContainText('WTI 원유')
  await expect(form).toContainText(/매도 가능\s*0.8계약/)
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
  const ticket = page.getByRole('form', { name: '대회 주문' })
  const holding = page.getByRole('region', { name: '보유 수익률' })
  // Its product is not in the list: the default icon stands in.
  await expect(holding.locator('.home-asset-icon').first()).toBeVisible()
  expect(lookups).toBe(0)
  await holding.getByRole('button').click()
  await expect(page.getByRole('alert').filter({ hasText: '보유 종목의 주문 조건' })).toBeVisible()
  await expect(ticket.getByRole('button', { name: '매수 주문' })).toBeDisabled()
  await page.getByRole('alert').filter({ hasText: '보유 종목의 주문 조건' }).getByRole('button', { name: '다시 불러오기' }).click()
  await expect(ticket.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
  await expect(page.locator('.terminal-instruments li')).toHaveCount(1)
  await expect.poll(() => lookups).toBe(2)
  await expect(page.getByText('이 종목은 신규 매수를 할 수 없어요. 보유 수량은 매도할 수 있어요.')).toBeVisible()
  await expect(ticket.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await ticket.getByLabel(/주문 가격/).fill('100')
  await ticket.getByRole('button', { name: '매도 주문' }).click()
  held = false
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0]).toMatchObject({ productRuleId: coin.id, side: 'sell' })
  await expect(holding).toHaveCount(0)
  await expect(page.locator('.terminal-instruments li button').first()).toHaveAttribute('aria-pressed', 'true')
})

test('Arena keeps the desktop trading layout and reads one private standing', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const rankingReads: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/leaderboard')) rankingReads.push(request.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/arena/trade?contest=${contestId}`)
  const workspace = page.locator('.terminal-workspace')
  await expect(workspace.getByRole('form', { name: '대회 주문' })).toBeVisible()
  const list = requiredFixture(await workspace.getByRole('complementary', { name: '거래 종목' }).boundingBox())
  const chart = requiredFixture(await workspace.getByLabel('선택한 종목 차트').boundingBox())
  const ticket = workspace.locator('form.terminal-ticket')
  const order = requiredFixture(await ticket.boundingBox())
  expect(list).toMatchObject({ x: 0, width: 352 })
  expect(order.width).toBe(304)
  expect(order.x).toBeGreaterThan(chart.x)
  // The same dividers as practice.
  await expect(ticket).toHaveCSS('border-left-width', '1px')
  await expect(ticket.locator('.terminal-order-method')).toHaveCSS('border-bottom-width', '1px')
  await expect(page.getByRole('button', { name: '지정가', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: 'Arena 메인' })).toHaveAttribute('href', `/arena?contest=${contestId}`)
  expect(rankingReads).toEqual([`https://api.orne.test/api/v1/me/competitions/${contestId}/leaderboard?limit=1`])
})

test('on a phone the Arena starts with the account, opens one instrument and orders in a sheet, like practice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const posted: Record<string, unknown>[] = []
  const position = { ...arenaProduct, productRuleId: arenaProduct.id, quantity: '2', reservedQuantity: '0', availableQuantity: '2' }
  await page.route(url => url.pathname.includes(`/me/competitions/${contestId}/`), route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: [position], nextCursor: null } })
    if (path.endsWith('/spot-positions/rule1')) return route.fulfill({ json: position })
    if (path.endsWith('/spot-limit-orders')) {
      const receipt = (body: Record<string, unknown>) => ({ ...body, id: 'l1', sequence: 1, remainingQuantity: body.quantity, filledQuantity: '0', cancelledQuantity: '0', currency: 'USDT', status: 'open', createdAt: new Date().toISOString() })
      if (route.request().method() === 'GET') return route.fulfill({ json: posted.map(receipt) })
      const body = route.request().postDataJSON(); posted.push(body)
      return route.fulfill({ json: receipt(body) })
    }
    return route.fallback()
  })
  await page.goto(`/arena/trade?contest=${contestId}`)
  const card = page.getByRole('region', { name: '내 성과' }), dock = page.getByRole('group', { name: '주문하기' })
  await expect(card).toContainText('내 순위')
  await expect(card).toContainText('주문 가능 금액')
  const top = async (selector: string) => requiredFixture(await page.locator(selector).first().boundingBox()).y
  expect(await top('.mobile-account-card')).toBeLessThan(await top('.personal-activity'))
  expect(await top('.personal-activity')).toBeLessThan(await top('.terminal-market'))
  await expect(page.getByLabel('선택한 종목 차트')).toHaveCount(0)
  await expect(page.getByRole('form', { name: '대회 주문' })).toHaveCount(0)
  await expect(dock).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.locator('.terminal-instruments button').first().click()
  await expect(page).toHaveURL(new RegExp(`contest=${contestId}&market=rule1`))
  await expect(page.getByLabel('선택한 종목 차트')).toBeVisible()
  await expect(card).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Arena 메인' })).toHaveCount(0)
  await dock.getByRole('button', { name: '매도' }).click()
  const form = page.getByRole('form', { name: '대회 주문' })
  await expect(form.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.mobile-order-sheet > header').getByRole('button', { name: '닫기' }).click()
  await expect(form).toBeHidden()
  await dock.getByRole('button', { name: '매도' }).click()
  await form.getByLabel(/주문 가격/).fill('100')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => posted.length).toBe(1)
  expect(posted[0]).toMatchObject({ productRuleId: 'rule1', side: 'sell', quantity: '1', limitPrice: '100' })
  // The accepted order closes the sheet and stays on the instrument.
  await expect(form).toBeHidden()
  await expect(dock).toBeVisible()

  await page.getByRole('button', { name: '뒤로가기' }).click()
  await expect(card).toBeVisible()
  await page.locator('.mobile-holdings button').click()
  await expect(dock).toBeVisible()
  await page.getByRole('button', { name: '뒤로가기' }).click()
  // An order opens its instrument too.
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await page.locator('.activity-records').getByRole('button', { name: /차트 보기$/ }).click()
  await expect(dock).toBeVisible()
  // A mistyped or removed instrument returns to the list.
  await page.goto(`/arena/trade?contest=${contestId}&market=missing`)
  await expect(card).toBeVisible()
  await expect(page).not.toHaveURL(/market=/)
})

test('a phone keeps a sell-only holding open after it is sold out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const coin = { ...arenaProduct, id: 'eth-rule', assetId: 'eth', code: 'ETHUSDT', instrumentId: 'binance:ETHUSDT', marketId: 'binance-eth' }
  const position = { ...coin, productRuleId: coin.id, quantity: '1', reservedQuantity: '0', availableQuantity: '1' }
  let held = true
  await page.route(url => url.pathname.includes(`/me/competitions/${contestId}/`), route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/spot-positions/eth-rule/product')) return route.fulfill({ json: coin })
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: held ? [position] : [], nextCursor: null } })
    if (path.endsWith('/spot-positions/eth-rule')) return route.fulfill({ json: { ...position, ...(!held && { quantity: '0', availableQuantity: '0' }) } })
    if (path.endsWith('/spot-limit-orders') && route.request().method() === 'POST') {
      held = false
      const body = route.request().postDataJSON()
      return route.fulfill({ json: { ...body, id: 'l1', sequence: 1, remainingQuantity: '0', filledQuantity: '1', cancelledQuantity: '0', currency: 'USDT', status: 'filled', createdAt: new Date().toISOString() } })
    }
    return route.fallback()
  })
  await page.goto(`/arena/trade?contest=${contestId}`)
  await page.locator('.mobile-holdings button').click()
  const dock = page.getByRole('group', { name: '주문하기' })
  await expect(dock.getByRole('button', { name: '매수' })).toBeDisabled()
  await dock.getByRole('button', { name: '매도' }).click()
  const form = page.getByRole('form', { name: '대회 주문' })
  await form.getByLabel(/주문 가격/).fill('100')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: '주문', exact: true }).click()
  await expect(form).toBeHidden()
  await expect(page.locator('.terminal-quote h2')).toHaveText('이더리움')
  await expect(dock.getByRole('button', { name: '매수' })).toBeDisabled()
})

test('holding valuations use the chart quote, and remaining spot basis', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const item = { ...arenaProduct, currency: 'USD', code: 'TSLAUSDT', marketId: 'binance-tsla',
    assetId: 'tsla', instrumentId: 'binance:TSLAUSDT', assetCategory: 'equity' }
  const row = { productRuleId: item.id, quantity: '2', currency: 'USD' }
  await page.route('**/spot-products?**', route => route.fulfill({ json: { items: [item], nextCursor: null } }))
  await page.route('**/spot-positions?**', route => route.fulfill({ json: { items: [{
    ...item, ...row, reservedQuantity: '0', availableQuantity: '2',
  }], nextCursor: null } }))
  await page.route('**/spot-executions?**', route => {
    const after = Number(new URL(route.request().url()).searchParams.get('after'))
    const items = after === 0 ? [{ ...row, sequence: 1, quantity: '3', side: 'buy', cashAmount: '300', grossAmount: '297' }]
      : after === 1 ? [{ ...row, sequence: 2, quantity: '1', side: 'sell', cashAmount: '150', grossAmount: '150' }] : []
    return route.fulfill({ json: { items, nextCursor: after === 0 ? 1 : null } })
  })
  await page.route('**/instruments/reference-prices?**', route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item')
    return route.fulfill({ json: { items: keys.map(key => ({ key, currency: key.split('|')[1],
      value: '110', status: 'single_market', reasons: [], asOf: new Date().toISOString() })) } })
  })
  await page.route(/\/(candles|reference-bars)\?/, route => route.fulfill({ json: { status: 'available', reasons: [], nextBefore: null, barType: 'sampled_converted_reference',
    items: Array.from({ length: 30 }, (_, i) => ({ openTime: new Date(Date.UTC(2026, 10, 18, 0, i)).toISOString(), open: '100', high: '111', low: '95', close: '110', volume: '10' })) } }))
  await page.goto('/arena/trade?contest=' + contestId)
  const chart = page.locator('.terminal-current-quote [data-price-value]').first()
  const holding = page.getByRole('region', { name: '보유 수익률' }).getByRole('listitem')
  await expect(chart).toHaveAttribute('data-price-value', '110')
  await expect(holding).toContainText('$220.00')
  await expect(holding).toContainText('+$20.00(+10.00%)')
  // The chart marks the average purchase price before fees, as in practice.
  await expect(page.getByLabel('선택한 종목 차트').getByText(/^\s*내 평균 \$99(\.0+)?$/)).toBeAttached()
})

test('an offscreen dollar holding follows its price, and stays when the server exchange rate expires', async ({ page }) => {
  await page.clock.install()
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const now = Date.now()
  await page.route('**/net-liquidation', route => route.fulfill({ json: {
    competitionId: contestId, reportingCurrency: 'KRW', competitionStatus: 'running', evaluatedAt: new Date(now - 1000).toISOString(),
    valuation: { status: 'available', equityKrw: '100000000', exits: [
      { marketId: 'binance-tsla', currency: 'USD', quantity: '2', exitPrice: '100', exitFee: '0.2',
        netProceeds: '199.8', kind: 'spot', exitSide: 'sell' },
    ], currencies: [{ currency: 'KRW', cashBeforeExits: '99720000', fxRate: '1', fxFeeRate: '0', fxExpiresAt: null }, { currency: 'USD', cashBeforeExits: '0', fxRate: '1400', fxFeeRate: '0', fxExpiresAt: new Date(now + 10000).toISOString() }] },
  } }))
  let price = '100'
  const packet = (url: string) => ({ full: true, items: new URL(url).searchParams.getAll('item').map(key => ({
    key, currency: key.split('|')[1], value: key.endsWith('|KRW') ? String(Number(price) * 1400) : price, asOf: new Date(now - (price === '100' ? 1500 : 500)).toISOString(),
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
  await page.goto('/arena/trade?contest=' + contestId)
  const metrics = page.getByRole('region', { name: '내 계좌' })
  await expect(metrics).toContainText('100,000,000원')
  await expect.poll(() => ready).toBe(true)
  price = '105'
  release()
  await expect(metrics).toContainText('100,014,000원')
  await page.clock.fastForward(10001)
  await expect(metrics).toContainText('100,014,000원')
})

/** Holds account and position rereads until released, so a test can act while they are on their way. */
async function heldRereads(page: Page) {
  let hold: Promise<void> | null = null, release = () => {}, reads = 0
  let answer: 'open' | 'closed' | 'error' = 'open'
  const f = await trading(page, { before: async p => {
    await p.route(url => url.pathname.includes('/me/competitions/') && /\/(?:account|spot-positions\/rule1)$/.test(url.pathname), async route => {
      if (hold) { reads++; await hold }
      if (answer === 'open' || !route.request().url().endsWith('/account')) return route.fallback()
      return route.fulfill(answer === 'error' ? { status: 503, json: { code: 'UNAVAILABLE' } } : { json: { ...arenaAccount, tradingEnabled: false } })
    })
  } })
  const form = page.getByRole('form', { name: '대회 주문' })
  // A filled order makes the page reread the account.
  await form.getByRole('button', { name: '시장가', exact: true }).click()
  await form.getByRole('button', { name: '매수 주문', exact: true }).click()
  const start = () => { reads = 0; hold = new Promise(resolve => { release = resolve }) }
  start()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => reads).toBe(2)
  return { ...f, form, start, reads: () => reads, finish: (next: typeof answer) => { answer = next; hold = null; release() } }
}

async function reviewSell(page: Page, form: ReturnType<Page['getByRole']>) {
  await form.getByRole('button', { name: '매도', exact: true }).click()
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문 가격 (USDT)').fill('110000')
  await page.getByRole('button', { name: '전량', exact: true }).click()
  await form.getByRole('button', { name: '매도 주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('매도')
}

test('a sell chosen while the account is reread stays a sell and is sent once', async ({ page }) => {
  const f = await heldRereads(page)
  await expect(page.getByText('현재 신규 주문이 중단됐어요.')).toHaveCount(0)
  await reviewSell(page, f.form)
  let answerOrder = () => {}
  const answered = new Promise<void>(resolve => { answerOrder = resolve })
  let sends = 0
  await page.route('**/spot-limit-orders', async route => {
    if (route.request().method() === 'POST') { sends++; await answered }
    return route.fallback()
  })
  const send = page.getByRole('dialog').getByRole('button', { name: '주문', exact: true })
  await send.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
  await expect.poll(() => sends).toBe(1)
  // The first reread lands while the order is still unanswered; nothing opens a second send.
  f.finish('open')
  await expect(f.form.getByRole('button', { name: '매도', exact: true })).toBeDisabled()
  await expect(f.form.locator('button[type=submit]')).toBeDisabled()
  answerOrder()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(f.form.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(sends).toBe(1)
  expect(f.posted).toHaveLength(2)
  expect(f.posted[1]).toMatchObject({ side: 'sell', quantity: '0.8', limitPrice: '110000' })
})

for (const result of ['closed', 'error'] as const) test(`a reread that ends ${result} stops an order already under review`, async ({ page }) => {
  const f = await heldRereads(page)
  await reviewSell(page, f.form)
  f.finish(result)
  const sell = f.form.getByRole('button', { name: '매도', exact: true })
  await expect(sell).toBeDisabled()
  const dialog = page.getByRole('dialog'), send = dialog.getByRole('button', { name: '주문', exact: true })
  await expect(send).toBeDisabled()
  await dialog.getByRole('button', { name: '취소하기', exact: true }).click()
  expect(f.posted).toHaveLength(1)
  if (result === 'error') {
    // The next read being on its way does not reopen the ticket; only its success does.
    f.start()
    await page.getByRole('button', { name: '다시 불러오기' }).click()
    await expect.poll(f.reads).toBe(2)
    await expect(sell).toBeDisabled()
    f.finish('open')
    await expect(sell).toBeEnabled()
  }
})

test('the ticket estimates the fee at the limit price', async ({ page }) => {
  await trading(page)
  const form = page.getByRole('form', { name: '대회 주문' }), estimate = form.locator('.terminal-estimate')
  await form.getByRole('button', { name: '시장가', exact: true }).click()
  await expect(estimate).toContainText('예상 수수료체결 시 확정')
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await form.getByLabel('주문 가격 (USDT)').fill('110000')
  await form.getByLabel('수량', { exact: true }).fill('1')
  await expect(estimate.getByTitle('22', { exact: true })).toHaveText('22 USDT')
  await expect(estimate.getByTitle('110000', { exact: true })).toBeVisible()
  await expect(page.getByText('이 종목은 신규 매수를 할 수 없어요.', { exact: false })).toHaveCount(0)
})

/** A signed-in member socket that sends notices the way the server does: `clientKey` sits on the frame, not in `data`. */
async function commandChannel(page: Page) {
  let push: (frame: unknown) => void = () => {}
  let subscribed = false
  await page.route('https://api.orne.test/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, capabilities: { privateSocket: 1 } } }))
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    push = frame => ws.send(JSON.stringify(frame))
    push({ v: 1, type: 'hello', seq: 1, data: {} })
    ws.onMessage(raw => {
      const frame = JSON.parse(String(raw)) as { type: string; id?: string }
      if (frame.type === 'logout') return
      push({ v: 1, type: 'ok', re: frame.id, op: frame.type })
      if (frame.type === 'private.subscribe') subscribed = true
    })
  })
  // The list keeps every toast, also one that has left the screen.
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { notices: seen })
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node instanceof HTMLElement && node.classList.contains('orne-toast')) seen.push(node.textContent ?? '')
    }))).observe(document, { childList: true, subtree: true })
  })
  return {
    subscribed: () => subscribed,
    committed: (clientKey: unknown, competition = contestId) => push({ v: 1, type: 'private', topic: `arena:${competition}`, event: 'command', kind: 'spot-order', clientKey, orderId: 'ioc1' }),
    accepted: async () => (await page.evaluate(() => (window as unknown as { notices: string[] }).notices)).filter(text => text === '주문이 접수됐어요.').length,
  }
}
const pendingKeys = (page: Page) => page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('orne:arena:pending:')))

for (const phone of [false, true]) test(`a command notice settles an order whose reply was lost, once and without another send${phone ? ', with the phone sheet closed' : ''}`, async ({ page }) => {
  let channel: Awaited<ReturnType<typeof commandChannel>> | undefined
  const f = await trading(page, { lost: true, before: async p => { channel = await commandChannel(p) } })
  const { committed, accepted, subscribed } = requiredFixture(channel)
  const form = page.getByRole('form', { name: '대회 주문' }), dock = page.getByRole('group', { name: '주문하기' })
  if (phone) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/arena/trade?contest=${contestId}&market=rule1`)
    await dock.getByRole('button', { name: '매수' }).click()
  }
  await expect.poll(subscribed).toBe(true)
  await form.getByRole('button', { name: '시장가', exact: true }).click()
  await form.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: '주문', exact: true }).click()
  const resend = form.getByRole('button', { name: '매수 주문 다시 보내기' })
  await expect(resend).toBeEnabled({ timeout: 10_000 })
  if (phone) {
    await page.locator('.mobile-order-sheet > header').getByRole('button', { name: '닫기' }).click()
    await expect(form).toBeHidden()
  }
  const key = f.posted[0].clientKey
  committed('e0000000-0000-0000-0000-000000000009')
  committed(key, 'd0000000-0000-0000-0000-000000000009')
  await page.waitForTimeout(500)
  expect(await accepted()).toBe(0)
  expect(await pendingKeys(page)).toHaveLength(1)
  committed(key); committed(key)
  await expect.poll(accepted).toBe(1)
  await page.waitForTimeout(500)
  expect(await accepted()).toBe(1)
  expect(await pendingKeys(page)).toEqual([])
  if (phone) await dock.getByRole('button', { name: '매수' }).click()
  await expect(form.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  expect(f.posted).toHaveLength(3)
  expect(new Set(f.posted.map(body => body.clientKey)).size).toBe(1)
})

test('a command notice that beats a lost reply stops the quiet resends', async ({ page }) => {
  let channel: Awaited<ReturnType<typeof commandChannel>> | undefined, sends = 0
  await trading(page, { before: async p => {
    channel = await commandChannel(p)
    await p.route(`**/me/competitions/${contestId}/spot-orders`, async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      sends++
      channel?.committed(route.request().postDataJSON().clientKey)
      await new Promise(resolve => setTimeout(resolve, 200))
      return route.abort('failed')
    })
  } })
  const { accepted, subscribed } = requiredFixture(channel)
  await expect.poll(subscribed).toBe(true)
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(accepted).toBe(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  // Longer than both quiet resend waits.
  await page.waitForTimeout(4500)
  expect(sends).toBe(1)
  expect(await accepted()).toBe(1)
  expect(await pendingKeys(page)).toEqual([])
})

const arenaNvidia = { ...arenaProduct, id: 'rule2', code: 'NVDAUSDT', marketId: 'binance-nvda', assetId: 'nvda', instrumentId: 'binance:NVDAUSDT', unit: 'share', currency: 'USD', quantityStep: '1' }
test('a resent Arena order that partly filled keeps its exact quantities while another instrument is chosen', async ({ page }) => {
  await trading(page, { lost: true, before: async p => {
    await p.route(`**/me/competitions/${contestId}/spot-products?**`, route => route.fulfill({ json: { items: [arenaProduct, arenaNvidia], nextCursor: null } }))
  } })
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  const resend = page.getByRole('button', { name: '매수 주문 다시 보내기' })
  await expect(resend).toBeVisible({ timeout: 10_000 })
  await page.locator('.terminal-instruments').getByRole('button', { name: /엔비디아/ }).click()
  await resend.click()
  await expect(page.locator('.orne-toast').filter({ hasText: '일부만' })).toHaveText('일부만 체결됐어요. 체결 0.5 · 취소 0.5')
})

test('a phone address opens an Arena instrument on the second page, also after a reload, and an unknown one returns to the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await arenaSession(page); await arenaFixture(page, { joined: true })
  await page.route(`**/me/competitions/${contestId}/spot-products?**`, route => route.fulfill({ json: new URL(route.request().url()).searchParams.get('after')
    ? { items: [arenaNvidia], nextCursor: null } : { items: [arenaProduct], nextCursor: 'p2' } }))
  await page.goto(`/arena/trade?contest=${contestId}&market=rule2`)
  const chart = page.getByLabel('선택한 종목 차트')
  await expect(chart).toContainText('엔비디아')
  await page.reload()
  await expect(chart).toContainText('엔비디아')
  await expect(page).toHaveURL(/market=rule2/)
  await page.goto(`/arena/trade?contest=${contestId}&market=missing`)
  await expect(page).not.toHaveURL(/market=/)
  await expect(page.getByRole('region', { name: '내 성과' })).toBeVisible()
})

test('the orders of the instrument on the chart are found past a page of others and cancelled there', async ({ page }) => {
  const f = await trading(page)
  f.limits.push({ id: 'limit1', quantity: '1' })
  // A server that does not know the filter yet answers with every order.
  const order = { marketId: 'binance-nvda', instrumentId: 'binance:NVDAUSDT', code: 'NVDAUSDT', unit: 'contract', type: 'limit', side: 'buy', currency: 'USDT', status: 'open',
    requestedQuantity: '1', filledQuantity: '0', remainingQuantity: '1', cancelledQuantity: '0', limitPrice: '90', createdAt: '2026-11-29T00:00:00Z' }
  let fail = true
  await page.route('**/spot-order-history?**', route => new URL(route.request().url()).searchParams.get('after') && fail ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }) : route.fulfill({ json: new URL(route.request().url()).searchParams.get('after')
    ? { items: [{ ...order, orderId: 'limit1', productRuleId: arenaProduct.id, marketId: arenaProduct.marketId, instrumentId: arenaProduct.instrumentId, code: arenaProduct.code, ...(f.cancelled() && { status: 'cancelled', remainingQuantity: '0', cancelledQuantity: '1' }) }], nextCursor: null }
    : { items: [{ ...order, orderId: 'other', productRuleId: 'rule2' }], nextCursor: 'p2' } }))
  await page.getByRole('button', { name: '내역', exact: true }).click()
  const history = page.getByRole('region', { name: '내역', exact: true })
  await expect(history.getByRole('alert')).toBeVisible()
  await expect(history).not.toContainText('주문이 없어요.')
  fail = false
  await history.getByRole('button', { name: '다시 불러오기' }).click()
  await history.getByRole('button', { name: '주문 취소' }).click()
  await expect.poll(f.cancelled).toBe(1)
  await expect(history.getByRole('button', { name: '주문 취소' })).toHaveCount(0)
})

test('the left column stays where it is while the page scrolls to its end and the wheel turns over it', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  await page.setViewportSize({ width: 1366, height: 700 })
  await page.goto(`/arena/trade?contest=${contestId}`)
  await expect(page.locator('.terminal-instruments li')).not.toHaveCount(0)
  const column = page.getByRole('complementary', { name: '거래 종목' }), place = await column.boundingBox()
  expect(place).toMatchObject({ x: 0, y: 52, height: 648 })
  await page.getByRole('region', { name: '내 계좌' }).hover()
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0)
  expect(await column.boundingBox()).toEqual(place)
  // Nothing of the footer lies under it.
  expect(requiredFixture(await page.locator('.site-footer-inner').boundingBox()).x).toBeGreaterThan(requiredFixture(place).width)
})
