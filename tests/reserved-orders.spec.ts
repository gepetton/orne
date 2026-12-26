// Reserved orders: hidden until the server opens them, then a limit order with two more fields.
import { test, expect, type Page, type Locator } from '@playwright/test'
import { api, fixture, product } from './personal-order-fixture'
import { arenaAccount, arenaContest, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'
import { mockDomesticStocks } from './domestic-stock-fixture'

const uuid = expect.stringMatching(/^[0-9a-f-]{36}$/)
type Status = { capabilities?: Record<string, unknown>; features?: Record<string, unknown> }
const opened: Status = { capabilities: { reservedOrders: 1 }, features: { 'reserved-orders': true } }

async function server(page: Page, status: Status, reference: () => string | null) {
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: status }))
  await page.route('**/instruments/reference-prices?**', route => route.fulfill({ json: { items: new URL(route.request().url()).searchParams.getAll('item').map(key => ({
    key, value: reference(), currency: key.endsWith('KRW') ? 'KRW' : 'USD', status: reference() ? 'single_market' : 'unavailable', reasons: reference() ? [] : ['WIDE_SPREAD'], asOf: new Date().toISOString(),
  })) } }))
}

type Options = { status?: Status; reference?: string | null; lost?: number; refuse?: { status: number; code: string } }
/** One place that keeps orders the way the contract says, for either screen. */
function book(options: Options) {
  const posted: Record<string, unknown>[] = [], orders: Record<string, unknown>[] = []
  let lost = options.lost ?? 0, cancelled = 0
  return {
    posted, orders, cancelled: () => cancelled,
    place(body: Record<string, unknown>) {
      posted.push(body)
      // Lost before the server took it, when a refusal follows.
      if (options.refuse && lost-- > 0) return null
      if (options.refuse) return { status: options.refuse.status, json: { code: options.refuse.code } }
      let order = orders.find(item => item.clientKey === body.clientKey)
      if (!order) {
        const { watchPrice, watchDirection, ...limit } = body
        order = { ...limit, id: 'order-1', sequence: 1, side: String(body.side).toUpperCase(), status: watchPrice ? 'watching' : 'open', currency: 'KRW', filledQuantity: '0', remainingQuantity: body.quantity, cancelledQuantity: '0', reason: null, createdAt: new Date().toISOString(),
          ...(watchPrice ? { reserved: { watchPrice, watchDirection, triggeredAt: null, triggerPrice: null } } : {}) }
        orders.push(order)
      }
      return lost-- > 0 ? null : { json: order }
    },
    cancel() { cancelled++; const order = orders[0] ?? {}; return Object.assign(order, { status: 'cancelled', cancelledQuantity: order.remainingQuantity, remainingQuantity: '0' }) },
  }
}

async function practice(page: Page, options: Options = {}) {
  await fixture(page)
  await server(page, options.status ?? opened, () => options.reference === undefined ? '100' : options.reference)
  const f = book(options), root = `${api}/me/personal-account`
  await page.route(`${root}/products?**`, route => route.fulfill({ json: { items: [{ ...product, currency: 'KRW', priceTick: '1' }], nextCursor: null } }))
  await page.route(`${root}/orders**`, route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { items: f.orders, nextCursor: null } })
    const answer = f.place(route.request().postDataJSON())
    return !answer ? route.abort('failed') : 'status' in answer ? route.fulfill(answer) : route.fulfill({ json: { order: answer.json, tradeIds: [] } })
  })
  await page.route(`${root}/orders/order-1/cancel`, route => route.fulfill({ json: { order: f.cancel(), tradeIds: [] } }))
  await page.goto('/practice')
  const form = page.getByRole('form', { name: '개인 모의매매 주문' })
  await expect(form.getByRole('button', { name: '지정가', exact: true })).toBeEnabled()
  return { ...f, form }
}

async function arena(page: Page, options: Options & { contest?: boolean } = {}) {
  await arenaSession(page); await arenaFixture(page, { joined: true }); await mockDomesticStocks(page)
  await server(page, options.status ?? opened, () => options.reference === undefined ? '100' : options.reference)
  const f = book(options), rule = { ...arenaProduct, currency: 'KRW', priceTick: '1' }
  const contest = { ...arenaContest, ...(options.contest === false ? {} : { reservedOrders: true }) }
  const previews: unknown[] = []
  await page.route(`${api}/competitions/${contestId}`, route => route.fulfill({ json: contest }))
  await page.route(`${api}/competitions/current`, route => route.fulfill({ json: { competition: contest } }))
  await page.route(`${api}/me/competitions/${contestId}/**`, route => {
    const path = new URL(route.request().url()).pathname, method = route.request().method()
    const position = { ...rule, productRuleId: rule.id, quantity: '2', reservedQuantity: '0', availableQuantity: '2' }
    if (path.endsWith('/spot-products')) return route.fulfill({ json: { items: [rule], nextCursor: null } })
    if (path.endsWith('/spot-positions/rule1')) return route.fulfill({ json: position })
    if (path.endsWith('/account')) return route.fulfill({ json: arenaAccount })
    if (path.endsWith('/funding-preview')) {
      previews.push(route.request().postDataJSON())
      return route.fulfill({ json: { productRuleId: rule.id, currency: 'KRW', cashAmount: '101', availableAmount: '100000000', shortfall: '0', estimatedFilledQuantity: '1', unfilledQuantity: '0' } })
    }
    if (path.endsWith('/spot-order-history')) return route.fulfill({ json: { nextCursor: null, items: f.orders.map(({ id, quantity, ...order }) => ({ ...rule, productRuleId: rule.id, ...order, orderId: id, type: 'limit', requestedQuantity: quantity })) } })
    if (path.endsWith('/spot-limit-orders/order-1/cancel')) return route.fulfill({ json: f.cancel() })
    if (path.endsWith('/spot-limit-orders') && method === 'POST') { const answer = f.place(route.request().postDataJSON()); return answer ? route.fulfill(answer) : route.abort('failed') }
    return route.fallback()
  })
  await page.goto(`/arena/trade?contest=${contestId}`)
  const form = page.getByRole('form', { name: '대회 주문' })
  await expect(form.getByRole('button', { name: '지정가', exact: true })).toBeEnabled()
  return { ...f, form, previews }
}

const places = { practice, arena }
const identity = { practice: { productId: product.id, type: 'limit' }, arena: { productRuleId: 'rule1' } }

async function reserve(form: Locator, side: '매수' | '매도', watch: string, price: string) {
  await form.getByRole('button', { name: side, exact: true }).click()
  await form.getByRole('button', { name: '예약', exact: true }).click()
  await form.getByLabel('감시 가격 (원)').fill(watch)
  await form.getByLabel('주문 가격 (원)').fill(price)
  await form.getByRole('button', { name: `${side} 예약`, exact: true }).click()
}
const confirm = (page: Page) => page.getByRole('dialog').getByRole('button', { name: '예약', exact: true }).click()

for (const place of ['practice', 'arena'] as const) {
  for (const [name, status] of [
    ['no values', {}], ['the switch closed', { ...opened, features: { 'reserved-orders': false } }], ['no switch', { capabilities: { reservedOrders: 1 }, features: {} }],
    ['an unknown version', { ...opened, capabilities: { reservedOrders: 2 } }], ['no capability', { features: { 'reserved-orders': true } }],
  ] as [string, Status][]) test(`${place} hides the reserved tab with ${name}`, async ({ page }) => {
    const read = page.waitForResponse('**/api/v1/site-status')
    const { form } = await places[place](page, { status })
    await read; await page.waitForTimeout(300)
    await expect(form.getByRole('group', { name: '주문방법' }).getByRole('button')).toHaveText(['시장가', '지정가', '내역'])
  })

  for (const [side, watch, price, direction, text] of [
    ['매수', '110', '111', 'at_or_above', '110원 이상이 되면'], ['매도', '90', '89', 'at_or_below', '90원 이하가 되면'],
  ] as const) test(`${place} sends a reserved ${side} as the contract says and cancels it while watching`, async ({ page }) => {
    const f = await places[place](page)
    await reserve(f.form, side, watch, price)
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`${side} 예약할까요?`)
    await expect(dialog).toContainText(`${text} 지정가 ${price}원`)
    await expect(dialog).not.toContainText('예상 체결')
    await confirm(page)
    await expect.poll(() => f.posted).toEqual([{ clientKey: uuid, ...identity[place], side: side === '매수' ? 'buy' : 'sell', timeInForce: 'GTC', quantity: '1', limitPrice: price, mode: 'simulation', watchPrice: watch, watchDirection: direction }])
    // The preview asks only what the limit order needs.
    if ('previews' in f) expect(JSON.stringify(f.previews)).not.toContain('watch')
    await page.getByRole('button', { name: '내역', exact: true }).click()
    const row = page.locator('.activity-records > li').first()
    await expect(row).toContainText(`${side} 1주`)
    await expect(row).toContainText('예약 ')
    await expect(row).toContainText(`${text} 주문`)
    await expect(row).toContainText('감시 중')
    await row.getByRole('button', { name: '주문 취소' }).click()
    await expect(row).not.toContainText('감시 중')
    await expect(row.getByRole('button', { name: '주문 취소' })).toHaveCount(0)
    expect(f.cancelled()).toBe(1)
  })

  test(`${place} keeps the limit request as it was, even after the reserved tab was used`, async ({ page }) => {
    const f = await places[place](page)
    await f.form.getByRole('button', { name: '예약', exact: true }).click()
    await f.form.getByLabel('감시 가격 (원)').fill('110')
    await f.form.getByRole('button', { name: '지정가', exact: true }).click()
    await f.form.getByLabel('주문 가격 (원)').fill('95')
    await f.form.getByRole('button', { name: '매수 주문', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
    await expect.poll(() => f.posted).toEqual([{ clientKey: uuid, ...identity[place], side: 'buy', timeInForce: 'GTC', quantity: '1', limitPrice: '95', mode: 'simulation' }])
  })

  test(`${place} resends an unknown reserved order with the same body after a reload`, async ({ page }) => {
    const f = await places[place](page, { lost: 3 })
    await reserve(f.form, '매수', '110', '111'); await confirm(page)
    await expect(f.form.getByRole('button', { name: '매수 주문 다시 보내기' })).toBeEnabled({ timeout: 10_000 })
    await page.reload()
    await f.form.getByRole('button', { name: '매수 주문 다시 보내기' }).click()
    await expect.poll(() => f.posted.length).toBe(4)
    for (const body of f.posted) expect(body).toEqual(f.posted[0])
    expect(f.posted[0]).toMatchObject({ watchPrice: '110', watchDirection: 'at_or_above' })
    expect(f.orders).toHaveLength(1)
    await expect(f.form.getByRole('button', { name: '매수 주문', exact: true })).toBeVisible()
  })

  test(`${place} blocks a reservation without the price orders use, or at that price`, async ({ page }) => {
    const f = await places[place](page, { reference: null })
    await f.form.getByRole('button', { name: '예약', exact: true }).click()
    await f.form.getByLabel('감시 가격 (원)').fill('110'); await f.form.getByLabel('주문 가격 (원)').fill('111')
    await expect(f.form).toContainText('지금 가격을 확인하지 못해 예약할 수 없어요.')
    await expect(f.form.getByRole('button', { name: '매수 예약', exact: true })).toBeDisabled()
    expect(f.posted).toEqual([])
  })

  for (const [status, code, message] of [
    [409, 'RESERVED_PRICE_ALREADY_REACHED', '이미 감시 가격에 닿았어요.'], [409, 'RESERVED_PRICE_UNAVAILABLE', '호가 차이가 커서'],
    [409, 'RESERVED_ORDERS_NOT_IN_COMPETITION', '이 대회에서는 예약 주문을'], [503, 'RESERVED_ORDERS_CLOSED', '예약 주문을 새로 받지 않아요.'],
  ] as const) test(`${place} explains ${code} and lets the member order again`, async ({ page }) => {
    const f = await places[place](page, { refuse: { status, code } })
    await reserve(f.form, '매수', '110', '111'); await confirm(page)
    await expect(page.locator('.orne-toast')).toContainText(message)
    await expect(f.form.getByRole('button', { name: '매수 예약', exact: true })).toBeEnabled()
    expect(f.posted).toHaveLength(1)
  })
}

for (const place of ['practice', 'arena'] as const) test(`${place} fills both reserved prices in once and waits for the watched one to change`, async ({ page }) => {
  // Two reads of the price, each some fifteen seconds after the last.
  test.setTimeout(75_000)
  let reference: string | null = null
  const options = { get reference() { return reference } }
  const f = await places[place](page, options), watch = f.form.getByLabel('감시 가격 (원)'), order = f.form.getByLabel('주문 가격 (원)')
  const message = f.form.locator('.reserved-message'), submit = f.form.getByRole('button', { name: '매수 예약', exact: true })
  await f.form.getByRole('button', { name: '예약', exact: true }).click()
  await expect(watch).toHaveValue(''); await expect(submit).toBeDisabled()
  // A field written in before the first price stays as it is.
  await order.fill('105')
  reference = '100.4'
  await expect(watch).toHaveValue('100', { timeout: 25_000 }); await expect(order).toHaveValue('105')
  await expect(message).toBeEmpty(); await expect(submit).toBeDisabled()
  // The market moving away neither rewrites the fields nor opens the button.
  reference = '120'
  await page.waitForResponse(async response => response.url().includes('/reference-prices?') && (await response.text()).includes('"120"'), { timeout: 30_000 }); await page.waitForTimeout(500)
  await expect(watch).toHaveValue('100'); await expect(order).toHaveValue('105')
  await expect(submit).toBeDisabled(); await expect(message).toBeEmpty()
  await watch.fill('120'); await expect(message).toHaveText('감시 가격이 지금 가격과 같아요. 다른 가격을 입력해 주세요.'); await expect(submit).toBeDisabled()
  await watch.fill('130'); await order.fill('131'); await expect(submit).toBeEnabled()
  // The orders are a look aside; the prices are still there afterwards.
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await f.form.getByRole('button', { name: '예약', exact: true }).click()
  await expect(watch).toHaveValue('130'); await expect(order).toHaveValue('131')
  await submit.click(); await confirm(page)
  await expect.poll(() => f.posted.length).toBe(1)
  expect(f.posted[0]).toMatchObject({ quantity: '1', watchPrice: '130', limitPrice: '131' })
  await expect(watch).toHaveValue('120'); await expect(order).toHaveValue('120'); await expect(submit).toBeDisabled()
})

for (const place of ['practice', 'arena'] as const) {
  for (const [status, code, message] of [[503, 'RESERVED_ORDERS_CLOSED', '예약 주문을 새로 받지 않아요.'], [409, 'RESERVED_PRICE_ALREADY_REACHED', '이미 감시 가격에 닿았어요.']] as const) {
    test(`${place} drops an unknown reserved order once a resend answers ${code}`, async ({ page }) => {
      const f = await places[place](page, { lost: 3, refuse: { status, code } })
      await reserve(f.form, '매수', '110', '111'); await confirm(page)
      await f.form.getByRole('button', { name: '매수 주문 다시 보내기' }).click({ timeout: 10_000 })
      await expect(page.locator('.orne-toast')).toContainText(message)
      await expect(page.locator('.orne-toast')).not.toContainText('다시 눌러')
      await expect(f.form.getByRole('button', { name: '매수 예약', exact: true })).toBeEnabled()
      expect(f.posted).toHaveLength(4)
      for (const body of f.posted) expect(body).toEqual(f.posted[0])
      await page.reload()
      await expect(f.form.getByRole('button', { name: '매수 주문', exact: true })).toBeVisible()
    })
  }

  test(`${place} still keeps an unknown order while all orders are paused`, async ({ page }) => {
    const f = await places[place](page, { lost: 1, refuse: { status: 503, code: 'ORDERS_PAUSED' } })
    await reserve(f.form, '매수', '110', '111'); await confirm(page)
    await expect(f.form.getByRole('button', { name: '매수 주문 다시 보내기' })).toBeEnabled({ timeout: 10_000 })
  })

  test(`${place} names reserved orders in the 100 order limit only while they are open`, async ({ page }) => {
    const f = await places[place](page, { refuse: { status: 409, code: 'OPEN_ORDER_LIMIT_REACHED' } })
    await reserve(f.form, '매수', '110', '111'); await confirm(page)
    await expect(page.locator('.orne-toast')).toContainText('지정가와 예약 주문은 합쳐서 100개까지')
  })
}

test('an Arena contest without reserved orders hides the tab and the rule', async ({ page }) => {
  const { form } = await arena(page, { contest: false })
  await page.waitForTimeout(300)
  await expect(form.getByRole('button', { name: '예약', exact: true })).toHaveCount(0)
  await page.goto(`/arena?contest=${contestId}&view=rules`)
  await expect(page.locator('.arena-rules')).toContainText('지정가')
  await expect(page.locator('.arena-rules dt').filter({ hasText: '예약' })).toHaveCount(0)
})

test('an Arena contest with reserved orders explains them in its rules', async ({ page }) => {
  await arena(page)
  await page.goto(`/arena?contest=${contestId}&view=rules`)
  await expect(page.locator('.arena-rules dt').filter({ hasText: '예약' })).toHaveCount(1)
})

test('Arena history names a reserved order that partly filled and one the contest ended', async ({ page }) => {
  const f = await arena(page)
  const order = { clientKey: 'k', side: 'BUY', currency: 'KRW', quantity: '10', limitPrice: '111', createdAt: '2027-02-03T01:20:00Z', reserved: { watchPrice: '110', watchDirection: 'at_or_above', triggeredAt: '2027-02-03T01:21:00Z', triggerPrice: '110' } }
  f.orders.push({ ...order, id: 'a', status: 'partially_filled', filledQuantity: '4', remainingQuantity: '6', cancelledQuantity: '0' },
    { ...order, id: 'b', status: 'expired', filledQuantity: '0', remainingQuantity: '0', cancelledQuantity: '10', reserved: { ...order.reserved, triggeredAt: null, triggerPrice: null } },
    { ...order, id: 'c', status: 'expired', filledQuantity: '4', remainingQuantity: '0', cancelledQuantity: '6' })
  await page.getByRole('button', { name: '내역', exact: true }).click()
  const rows = page.locator('.activity-records > li')
  await expect(rows.nth(0)).toContainText('부분 체결 대기 중')
  await expect(rows.nth(0)).not.toContainText('되면')
  await expect(rows.nth(0).getByRole('button', { name: '주문 취소' })).toBeVisible()
  await expect(rows.nth(1)).toContainText('대회 종료')
  await expect(rows.nth(1).getByRole('button', { name: '주문 취소' })).toHaveCount(0)
  // A receipt opens only for an order that filled.
  await rows.nth(2).getByRole('button', { name: /상세/ }).click()
  await expect(page.getByRole('dialog')).toContainText('주문 상태대회 종료')
})

test('practice warns about reserved prices only when needed', async ({ page }) => {
  const f = await practice(page)
  await f.form.getByRole('button', { name: '예약', exact: true }).click()
  const message = f.form.locator('.reserved-message')
  await f.form.getByLabel('감시 가격 (원)').fill('110'); await f.form.getByLabel('주문 가격 (원)').fill('109')
  await expect(message).toHaveText('주문 가격이 감시 가격보다 낮아 체결되지 않을 수 있어요.')
  await f.form.getByLabel('감시 가격 (원)').fill('100')
  await expect(message).toBeEmpty()
  await f.form.getByLabel('감시 가격 (원)').fill('110.5')
  await expect(message).toHaveText('감시 가격은 1 단위로 입력해 주세요.')
  await f.form.getByLabel('감시 가격 (원)').fill('110'); await f.form.getByLabel('주문 가격 (원)').fill('111')
  await expect(message).toBeEmpty()
  await f.form.getByRole('button', { name: '매수 예약', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('110원 이상이 되면'); await confirm(page)
  await expect.poll(() => f.posted).toEqual([{ clientKey: uuid, ...identity.practice, side: 'buy', timeInForce: 'GTC', quantity: '1', limitPrice: '111', mode: 'simulation', watchPrice: '110', watchDirection: 'at_or_above' }])
})

test('practice names a reserved order the operator cancelled', async ({ page }) => {
  const f = await practice(page)
  f.orders.push({ id: 'a', clientKey: 'k', productId: product.id, side: 'BUY', type: 'limit', status: 'cancelled', currency: 'KRW', quantity: '1', filledQuantity: '0', remainingQuantity: '0', cancelledQuantity: '1', limitPrice: '111', reason: 'OPERATOR_CANCELLED', createdAt: '2027-02-03T01:20:00Z', reserved: { watchPrice: '110', watchDirection: 'at_or_above', triggeredAt: null, triggerPrice: null } })
  await page.reload()
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await expect(page.locator('.activity-records > li').first()).toContainText('운영자 취소')
})

test('Arena rereads orders and holdings when the server says a reserved order started', async ({ page }) => {
  let send: (frame: unknown) => void = () => {}, holdings = 0
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    send = frame => ws.send(JSON.stringify(frame))
    send({ v: 1, type: 'hello', seq: 1, data: {} })
    ws.onMessage(raw => { const frame = JSON.parse(String(raw)) as { type: string; id?: string }; if (frame.type !== 'logout') send({ v: 1, type: 'ok', re: frame.id, op: frame.type }) })
  })
  const f = await arena(page, { status: { ...opened, capabilities: { reservedOrders: 1, privateSocket: 1 } } })
  f.orders.push({ clientKey: 'k', id: 'a', side: 'BUY', currency: 'KRW', quantity: '1', limitPrice: '111', status: 'watching', filledQuantity: '0', remainingQuantity: '1', cancelledQuantity: '0', createdAt: '2027-02-03T01:20:00Z', reserved: { watchPrice: '110', watchDirection: 'at_or_above', triggeredAt: null, triggerPrice: null } })
  await page.getByRole('button', { name: '내역', exact: true }).click()
  const row = page.locator('.activity-records > li').first()
  await expect(row).toContainText('감시 중')
  await page.waitForTimeout(1000)
  page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/spot-positions')) holdings++ })
  Object.assign(f.orders[0] ?? {}, { status: 'open', reserved: { watchPrice: '110', watchDirection: 'at_or_above', triggeredAt: '2027-02-03T01:21:00Z', triggerPrice: '110' } })
  send({ v: 1, type: 'private', topic: `arena:${contestId}`, event: 'financial', kind: 'reserved_order' })
  await expect(row).toContainText('대기 중', { timeout: 3000 })
  await expect(row).not.toContainText('감시 중')
  await expect.poll(() => holdings).toBeGreaterThan(0)
})
