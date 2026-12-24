import { test, expect, type Page } from '@playwright/test'
import { api, fixture, product } from './personal-order-fixture'
import { arenaAccount, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'

// Every notice the page shows, in order, so a doubled notice is caught even after it is replaced.
async function recordNotices(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { notices: seen })
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node instanceof HTMLElement && node.classList.contains('orne-toast')) seen.push(node.textContent ?? '')
    }))).observe(document, { childList: true, subtree: true })
  })
  return () => page.evaluate(() => (window as unknown as { notices: string[] }).notices)
}

async function phoneMarketBuy(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/practice?market=binance-samsung')
  await page.getByRole('group', { name: '주문하기' }).getByRole('button', { name: '매수' }).click()
  const sheet = page.locator('.mobile-order-sheet')
  await sheet.getByRole('button', { name: '시장가', exact: true }).click()
  await sheet.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: '주문', exact: true }).click()
  return sheet
}
const sheetOpen = (sheet: ReturnType<Page['locator']>) => sheet.evaluate(element => (element as HTMLDialogElement).open)

for (const [fill, message] of [
  ['full', '주문이 접수됐어요.'],
  ['partial', '일부만 체결됐어요. 체결 0.5주 · 취소 0.5주'],
  ['none', '주문이 체결되지 않고 취소됐어요.'],
] as const) test(`a phone market order (${fill} fill) shows its result once and closes the sheet`, async ({ page }) => {
  const notices = await recordNotices(page)
  const f = await fixture(page, { fill })
  const sheet = await phoneMarketBuy(page)
  await expect(page.locator('.orne-toast')).toHaveText(message)
  await expect(page.locator('.orne-toast')).toBeVisible()
  await expect.poll(() => sheetOpen(sheet)).toBe(false)
  await page.waitForTimeout(500)
  expect(await notices()).toEqual([message])
  expect(f.submitted).toHaveLength(1)
})

test('a refused phone order keeps the sheet open', async ({ page }) => {
  await fixture(page, { fill: 'full' })
  await page.route(`${api}/me/personal-account/orders`, route => route.request().method() === 'POST' ? route.fulfill({ status: 409, json: { code: 'QUOTE_STALE' } }) : route.fallback())
  const sheet = await phoneMarketBuy(page)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await sheetOpen(sheet)).toBe(true)
  await expect(sheet.getByRole('button', { name: '매수 주문', exact: true })).toBeVisible()
})

test('an unknown phone outcome keeps the sheet and resends the same order, then reports it once', { tag: '@smoke' }, async ({ page }) => {
  const notices = await recordNotices(page)
  const f = await fixture(page, { fill: 'full', lost: true })
  const sheet = await phoneMarketBuy(page)
  const resend = sheet.getByRole('button', { name: '매수 주문 다시 보내기' })
  await expect(resend).toBeVisible({ timeout: 10_000 })
  expect(await sheetOpen(sheet)).toBe(true)
  await resend.click()
  await expect.poll(() => sheetOpen(sheet)).toBe(false)
  await expect(page.locator('.orne-toast')).toHaveText('주문이 접수됐어요.')
  expect(new Set(f.submitted.map(body => body.clientKey)).size).toBe(1)
  expect((await notices()).filter(text => text === '주문이 접수됐어요.')).toHaveLength(1)
})

for (const first of ['notice', 'reply'] as const) test(`the member channel ${first} first still gives one notice`, async ({ page }) => {
  const notices = await recordNotices(page)
  const f = await fixture(page, { fill: 'full' })
  await page.route(`${api}/site-status`, route => route.fulfill({ json: { items: [], nextBefore: null, status: 'unavailable', reasons: [], capabilities: { privateSocket: 1, socketOrders: 1 } } }))
  await page.routeWebSocket(/\/api\/v1\/ws$/, ws => {
    const send = (frame: unknown) => ws.send(JSON.stringify(frame))
    send({ v: 1, type: 'hello', seq: 1, data: {} })
    ws.onMessage(raw => {
      const frame = JSON.parse(String(raw)) as { type: string; id?: string; order?: Record<string, string> }
      if (frame.type === 'order.place' && frame.order) {
        const order = { ...frame.order, id: 'c0000000-0000-0000-0000-000000000002', side: frame.order.side.toUpperCase(), status: 'filled', filledQuantity: frame.order.quantity, remainingQuantity: '0', cancelledQuantity: '0', inputAmount: null, createdAt: new Date().toISOString(), reason: null }
        f.orders.push(order)
        const notice = { v: 1, type: 'private', topic: 'personal', event: 'order', data: order }
        const reply = { v: 1, type: 'order.ack', re: frame.id, data: { order, tradeIds: [] } }
        for (const message of first === 'notice' ? [notice, reply, notice] : [reply, notice]) send(message)
        return
      }
      if (frame.type !== 'logout') send({ v: 1, type: 'ok', re: frame.id, op: frame.type })
    })
  })
  const sheet = await phoneMarketBuy(page)
  await expect.poll(() => sheetOpen(sheet)).toBe(false)
  await expect(page.locator('.orne-toast')).toHaveText('주문이 접수됐어요.')
  await page.waitForTimeout(500)
  expect(await notices()).toEqual(['주문이 접수됐어요.'])
})

test('Arena reports a partly filled market order once from its reply', { tag: '@smoke' }, async ({ page }) => {
  const notices = await recordNotices(page)
  await arenaSession(page); await arenaFixture(page, { joined: true })
  await page.route('https://api.orne.test/api/v1/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname
    if (!path.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (path.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, balances: [{ currency: 'USDT', availableCash: '100000', reservedCash: '0' }] } })
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (path.endsWith('/fx-quotes')) return route.fulfill({ status: 404, json: { code: 'CURRENT_FX_QUOTE_UNAVAILABLE' } })
    if (path.endsWith('/funding-preview')) return route.fulfill({ json: { productRuleId: arenaProduct.id, requestedQuantity: '1', currency: 'USDT', estimatedFilledQuantity: '0.5', unfilledQuantity: '0.5', cashAmount: '50010', availableAmount: '100000', shortfall: '0', sourceAt: new Date().toISOString() } })
    if (path.endsWith('/spot-orders') && request.method() === 'POST') {
      const body = request.postDataJSON()
      return route.fulfill({ json: { ...body, id: 'ioc1', requestedQuantity: body.quantity, filledQuantity: '0.5', cancelledQuantity: '0.5', currency: 'USDT', price: '100000', status: 'partially_filled', reason: 'LIQUIDITY_EXHAUSTED', createdAt: new Date().toISOString() } })
    }
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  const form = page.getByRole('form', { name: '대회 주문' })
  await form.getByRole('button', { name: '시장가', exact: true }).click()
  await form.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.locator('.orne-toast')).toHaveText(/^일부만 체결됐어요\. 체결 0\.5\S* · 취소 0\.5\S*$/)
  await page.waitForTimeout(500)
  expect(await notices()).toHaveLength(1)
})

test('switching the instrument clears the amount but keeps an order awaiting its result', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  const f = await fixture(page, { fill: 'full', lost: true })
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [product, { ...product, id: 'nvda', assetId: 'NVDA', marketId: 'binance-nvda', code: 'NVDAUSDT', currency: 'USD', unit: 'share' }], nextCursor: null } }))
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '금액으로', exact: true }).click()
  await page.locator('#personal-amount').fill('500000')
  await page.locator('.terminal-instruments').getByRole('button', { name: /엔비디아/ }).click()
  await expect(page.locator('#personal-amount')).toHaveValue('')

  // An unknown outcome stays resendable across a switch.
  await page.locator('.terminal-instruments').getByRole('button', { name: /삼성전자/ }).click()
  await ticket.getByRole('button', { name: '수량으로', exact: true }).click()
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  const resend = ticket.getByRole('button', { name: '매수 주문 다시 보내기' })
  await expect(resend).toBeVisible({ timeout: 10_000 })
  await page.locator('.terminal-instruments').getByRole('button', { name: /엔비디아/ }).click()
  await expect(resend).toBeVisible()
  await resend.click()
  await expect(page.locator('.orne-toast')).toHaveText('주문이 접수됐어요.')
  expect(new Set(f.submitted.map(body => body.clientKey)).size).toBe(1)
})

const openLimitMessage = '대기 중인 지정가 주문은 100개까지 걸 수 있어요. 기존 주문을 취소한 뒤 다시 주문해 주세요.'
test('a practice limit order over the open-order cap is refused and nothing is kept to resend', { tag: '@smoke' }, async ({ page }) => {
  const f = await fixture(page, { fill: 'full' })
  await page.route(`${api}/me/personal-account/orders`, route => route.request().method() === 'POST' ? route.fulfill({ status: 409, json: { code: 'OPEN_ORDER_LIMIT_REACHED' } }) : route.fallback())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/practice?market=binance-samsung')
  await page.getByRole('group', { name: '주문하기' }).getByRole('button', { name: '매수' }).click()
  const sheet = page.locator('.mobile-order-sheet')
  await sheet.getByRole('button', { name: '지정가', exact: true }).click()
  await sheet.getByLabel(/주문가격/).fill('100')
  await sheet.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(openLimitMessage)
  expect(await sheetOpen(sheet)).toBe(true)
  await expect(sheet.getByRole('button', { name: '매수 주문', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /다시 보내기/ })).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('orne:personal:pending:')))).toEqual([])
  expect(f.submitted).toHaveLength(0)
})

test('an Arena limit order over the open-order cap is refused and nothing is kept to resend', { tag: '@smoke' }, async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  let posts = 0
  await page.route('https://api.orne.test/api/v1/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname
    if (!path.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (path.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, balances: [{ currency: 'USDT', availableCash: '100000', reservedCash: '0' }] } })
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (path.endsWith('/fx-quotes')) return route.fulfill({ status: 404, json: { code: 'CURRENT_FX_QUOTE_UNAVAILABLE' } })
    if (path.endsWith('/funding-preview')) return route.fulfill({ json: { productRuleId: arenaProduct.id, requestedQuantity: '1', currency: 'USDT', cashAmount: '100', availableAmount: '100000', shortfall: '0', sourceAt: new Date().toISOString() } })
    if (path.endsWith('/spot-limit-orders') && request.method() === 'POST') { posts++; return route.fulfill({ status: 409, json: { code: 'OPEN_ORDER_LIMIT_REACHED' } }) }
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  const form = page.getByRole('form', { name: '대회 주문' })
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await form.getByLabel(/주문가격/).fill('100')
  await form.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(openLimitMessage)
  await expect(form.getByRole('button', { name: /다시 보내기/ })).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('orne:arena:pending:')))).toEqual([])
  expect(posts).toBe(1)
})

test('a phone address for an instrument that is neither listed nor held returns to the list once both lists are read', async ({ page }) => {
  let releaseProducts = () => {}
  const productsHeld = new Promise<void>(resolve => { releaseProducts = resolve })
  await fixture(page, { fill: 'full' })
  await page.route(`${api}/me/personal-account/products*`, async route => { await productsHeld; await route.fallback() })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/practice?market=binance-nope')
  // While the list is still loading the address stays as it is.
  await page.waitForTimeout(500)
  await expect(page).toHaveURL(/market=binance-nope/)
  releaseProducts()
  await expect(page).toHaveURL(/\/practice$/)
  await expect(page.locator('.arena-terminal')).toHaveAttribute('data-mobile-view', 'home')
  // A listed instrument and a held one keep their address.
  await page.goto('/practice?market=binance-samsung')
  await expect(page.locator('.arena-terminal')).toHaveAttribute('data-mobile-view', 'detail')
  await page.waitForTimeout(500)
  await expect(page).toHaveURL(/market=binance-samsung/)
})

const nvidia = { ...product, id: 'nvda', assetId: 'NVDA', marketId: 'binance-nvda', code: 'NVDAUSDT', currency: 'USD', unit: 'share', quantityStep: '1' }
test('a resent order that partly filled keeps its exact quantities while another instrument is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await fixture(page, { fill: 'partial', lost: true })
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [product, nvidia], nextCursor: null } }))
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  const resend = ticket.getByRole('button', { name: '매수 주문 다시 보내기' })
  await expect(resend).toBeVisible({ timeout: 10_000 })
  await page.locator('.terminal-instruments').getByRole('button', { name: /엔비디아/ }).click()
  await resend.click()
  // Neither the other instrument's whole-share step nor its unit name applies.
  await expect(page.locator('.orne-toast').filter({ hasText: '일부만' })).toHaveText('일부만 체결됐어요. 체결 0.5 · 취소 0.5')
})

test('a phone address opens a practice instrument on the second page, and an unknown one returns to the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page, { fill: 'full' })
  const reads: (string | null)[] = []
  await page.route(`${api}/me/personal-account/products?**`, route => {
    const after = new URL(route.request().url()).searchParams.get('after')
    reads.push(after)
    return route.fulfill({ json: after ? { items: [nvidia], nextCursor: null } : { items: [product], nextCursor: 'p2' } })
  })
  await page.goto('/practice?market=binance-nvda')
  await expect(page.getByLabel('선택한 종목 차트')).toContainText('엔비디아')
  await expect(page).toHaveURL(/market=binance-nvda/)
  expect(reads).toContain('p2')
  await page.goto('/practice?market=missing')
  await expect(page).not.toHaveURL(/market=/)
  await expect(page.locator('.terminal-instruments')).toBeVisible()
})
