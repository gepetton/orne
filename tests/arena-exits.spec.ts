import { test, expect, type Page } from '@playwright/test'
import { arenaFixture, arenaSession, arenaProduct, arenaAccount, contestId } from './arena-fixture'

async function conditions(page: Page, options: { empty?: boolean; futures?: boolean; short?: boolean; lost?: boolean; rejected?: boolean } = {}) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const posted: Record<string, unknown>[] = [], rows: Record<string, unknown>[] = []
  let lost = !!options.lost, cancelled = 0, lists = 0, status = 'armed'
  const suffix = options.futures ? 'leverage-exit-orders' : 'spot-exit-orders'
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname, method = r.method()
    if (!p.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (p.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, balances: [{ currency: 'USDT', availableCash: '10000', reservedCash: '0', isolatedMargin: '200' }] } })
    const position = { ...arenaProduct, productRuleId: 'rule1', quantity: '2', availableQuantity: '1.5', reservedQuantity: '0.5' }
    if (p.endsWith('/spot-positions')) return route.fulfill({ json: { items: options.empty ? [] : [position], nextCursor: null } })
    if (p.endsWith('/spot-positions/rule1')) return route.fulfill({ json: position })
    if (p.endsWith('/leverage-positions')) return route.fulfill({ json: { items: options.empty ? [] : [{ marginId: 'margin1', productRuleId: 'rule1', currency: 'USDT', side: options.short ? 'short' : 'long', quantity: '2', averageEntryPrice: '100', postedMargin: '200' }], nextCursor: null } })
    if (p.endsWith('/'+suffix)) {
      if (method === 'GET') { lists++; return route.fulfill({ json: rows.map(o => ({ ...o, status, ...(status === 'completed' ? { triggerKind: 'stop_loss', triggerPrice: '89', submittedQuantity: '0.5', filledQuantity: '0.2', cancelledQuantity: '0.3', executionStatus: 'partially_filled', reason: 'LIQUIDITY_EXHAUSTED' } : {}) })) }) }
      const body = r.postDataJSON(); posted.push(body); expect(r.headers().authorization).toMatch(/^Bearer /)
      if (options.rejected) return route.fulfill({ status: 409, json: { code: 'EXIT_TRIGGER_ALREADY_REACHED' } })
      if (!rows.length) rows.push({ ...body, id: 'condition1', sequence: 1, productRuleId: 'rule1', positionId: options.futures ? 'margin1' : undefined, direction: options.short ? 'short' : 'long', monitoredQuantity: body.quantity, currency: 'USDT', triggerBasis: options.short ? 'executable_ask' : 'executable_bid', status: 'armed', expiresAt: '2026-12-01T00:00:00+09:00', stopLoss: body.stopLoss ?? null, takeProfit: body.takeProfit ?? null })
      if (lost) { lost = false; return route.abort('failed') }
      return route.fulfill({ json: rows[0] })
    }
    if (p.endsWith('/'+suffix+'/condition1/cancel')) { cancelled++; expect(r.postData()).toBeNull(); status = 'cancelled'; return route.fulfill({ json: { ...rows[0], status } }) }
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  if (options.futures) await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: '선물 매매', exact: true }).click()
  const trigger = page.locator('.arena-order-column').getByRole('button', { name: '조건 주문', exact: true })
  await expect(trigger).toBeEnabled()
  expect(lists).toBe(0)
  const dialog = page.getByRole('dialog', { name: '조건 주문' })
  return { dialog, trigger, posted, rows, cancelled: () => cancelled, lists: () => lists, complete: () => { status = 'completed' } }
}
for (const futures of [false, true]) {
  test(`attach conditions before the first ${futures ? 'futures' : 'spot'} fill`, async ({ page }) => {
    const f = await conditions(page, { empty: true, futures })
    await f.trigger.click()
    await f.dialog.getByRole('textbox', { name: /손절/ }).fill('3')
    await f.dialog.getByRole('textbox', { name: /익절/ }).fill('5')
    await f.dialog.getByRole('button', { name: '적용' }).click()
    const ticket = page.locator('.arena-order-column')
    const summary = ticket.locator('.entry-condition-summary')
    await expect(summary).toHaveText(/손절 3%.*익절 5%/)
    await expect(ticket.locator('.terminal-submit')).toBeDisabled()
    await f.trigger.click()
    await f.dialog.getByRole('button', { name: '가격', exact: true }).click()
    await f.dialog.getByRole('textbox', { name: /손절/ }).fill('90')
    await f.dialog.getByRole('button', { name: '취소', exact: true }).click()
    await f.trigger.click()
    await expect(f.dialog.getByRole('textbox', { name: /손절/ })).toHaveValue('3')
    await f.dialog.getByRole('button', { name: '가격', exact: true }).click()
    await f.dialog.getByRole('textbox', { name: /손절/ }).fill('90')
    await f.dialog.getByRole('button', { name: '적용' }).click()
    await expect(summary).toHaveText('손절 90 USDT')
    await f.trigger.click()
    await f.dialog.getByRole('button', { name: '조건 해제' }).click()
    await expect(f.trigger).toBeVisible()
    await expect(summary).toHaveCount(0)
    expect(f.posted).toHaveLength(0)
    expect(f.lists()).toBe(0)
    await page.getByRole('tab', { name: '주문 내역' }).click()
    await expect(page.getByRole('button', { name: '조건 주문 내역' })).toHaveCount(0)
    await expect.poll(f.lists).toBeGreaterThan(0)
  })
}

for (const futures of [false, true]) {
  test(`history links attached conditions and the resulting ${futures ? 'futures' : 'spot'} order`, async ({ page }) => {
    const f = await conditions(page, { futures })
    const prefix = futures ? 'leverage' : 'spot'
    const leg = { conditionId: 'condition1', quantity: '1', status: 'completed', triggerKind: 'stop_loss', iocOrderId: 'exit1' }
    const base = { productRuleId: 'rule1', createdAt: '2026-11-28T08:03:00Z', currency: 'USD', quantity: '1',
      filledQuantity: '1', remainingQuantity: '0', cancelledQuantity: '0', leverage: 1, status: 'filled' }
    await page.route(`**/${prefix}-limit-orders?*`, route => route.fulfill({ json: [{ ...base, id: 'parent', limitPrice: '100',
      side: futures ? 'long' : 'buy', attachedExit: { mode: 'percent', currency: 'USD', stopLoss: '3', takeProfit: null, legs: [leg] } }] }))
    await page.route(`**/${prefix}-orders?*`, route => route.fulfill({ json: { items: [{ ...base, id: 'exit1', requestedQuantity: '1',
      side: futures ? 'short' : 'sell', openedQuantity: '0', closedQuantity: '1' }], nextCursor: null } }))
    f.rows.push({ id: 'condition1', productRuleId: 'rule1', iocOrderId: 'exit1' })
    f.complete()
    await page.getByRole('tab', { name: '주문 내역' }).click()
    const rows = page.getByRole('tabpanel').locator('.activity-records > li')
    await expect(rows.filter({ hasText: '손절 3%' })).toHaveCount(1)
    await expect(rows.filter({ hasText: '손절 발동' })).toHaveCount(1)
    await expect(rows).toHaveCount(2)
  })
}

for (const futures of [false, true]) for (const limit of [false, true]) {
  test(`supported attached exit survives preview and submit: ${futures ? 'leverage' : 'spot'} ${limit ? 'limit' : 'market'}`, async ({ page }) => {
    const f = await conditions(page, { empty: true, futures })
    await page.route('**/api/v1/site-status', route => route.fulfill({ json: { capabilities: { arenaEntryExits: 1 } } }))
    const resource = (futures ? 'leverage' : 'spot') + (limit ? '-limit-orders' : '-orders')
    const url = '**/api/v1/me/competitions/' + contestId + '/' + resource
    const attached = { mode: 'percent', stopLoss: '4' }
    let originalKey = ''
    await page.route(url + '/funding-preview', route => {
      const body = route.request().postDataJSON()
      expect(body.attachedExit).toEqual(attached)
      originalKey = body.clientKey
      return route.fulfill({ json: {
        currency: 'USDT', productRuleId: arenaProduct.id, openedQuantity: '1', openingReserve: '100',
        additionalCashRequired: '100', shortfall: '0', cashShortfall: '0', cashAmount: '100', requiredAmount: '100',
        attachedExit: { ...attached, estimatedEntryPrice: '100', estimatedStopLoss: '96', warning: null },
      } })
    })
    await page.route(url, route => route.request().method() === 'POST'
      ? route.fulfill({ json: {
        id: 'attached1', status: limit ? 'open' : 'filled', currency: 'USDT', openedQuantity: limit ? '0' : '1',
        filledQuantity: limit ? '0' : '1', remainingQuantity: limit ? '1' : '0', cancelledQuantity: '0', closedQuantity: '0',
        attachedExit: { ...attached, status: limit ? 'awaiting_fill' : 'armed', legs: [] },
      } }) : route.fallback())
    const ticket = page.locator('.arena-order-column')
    await ticket.getByRole('button', { name: limit ? '지정가' : '시장가', exact: true }).click()
    if (limit) await ticket.getByLabel(/주문가격/).fill('100')
    await f.trigger.click()
    await f.dialog.getByRole('textbox', { name: /손절/ }).fill('4')
    await f.dialog.getByRole('button', { name: '적용' }).click()
    await ticket.locator('.terminal-submit').click()
    const review = page.getByRole('dialog')
    await expect(review.getByRole('region', { name: '조건 주문 확인' })).toContainText('96 USDT')
    const request = page.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/' + resource))
    await review.getByRole('button', { name: futures ? '동의하고 선물 주문' : '주문', exact: true }).click()
    expect((await request).postDataJSON()).toMatchObject({ clientKey: originalKey, attachedExit: attached })
    await expect(review).toHaveCount(0)
    await expect(ticket.locator('.terminal-submit')).toBeEnabled()
    const pendingKeyPrefix = futures ? 'orne:arena:futures-pending:' : 'orne:arena:pending:'
    expect(await page.evaluate(prefix => Object.keys(sessionStorage).filter(key => key.startsWith(prefix)), pendingKeyPrefix)).toEqual([])
  })
}
