import { test, expect, type Page } from '@playwright/test'
import { arenaSession, arenaFixture, arenaAccount, arenaProduct, contestId } from './arena-fixture'

async function fxFixture(page: Page, options: { lost?: boolean; unavailable?: boolean; expired?: boolean; insufficient?: boolean; sufficientQuoteBalance?: boolean; capExceeded?: boolean } = {}) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const manualReads: string[] = [], posted: Record<string, unknown>[] = [], orderBodies: Record<string, unknown>[] = [], previews: Record<string, unknown>[] = []
  // A lost request fails the first try and both quiet resends, so the member's own retry is what lands.
  let lost = options.lost ? 3 : 0
  const quoteReads: string[] = []
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname, method = r.method()
    if (!p.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (p.endsWith('/spot-products')) return route.fulfill({ json: { items: [{ ...arenaProduct, currency: 'USD' }], nextCursor: null } })
    if (p.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, balances: [ { currency: 'KRW', availableCash: '100000', reservedCash: '0', isolatedMargin: '0', amountScale: 0 }, { currency: 'USD', availableCash: '10', reservedCash: '0', isolatedMargin: '0', amountScale: 6 } ] } })
    if (p.endsWith('/fx-quotes')) {
      quoteReads.push(p)
      return route.fulfill({ status: 404, json: { code: 'CURRENT_FX_QUOTE_UNAVAILABLE' } })
    }
    if (method === 'GET' && /\/(conversions|ledger|fx-preview)$/.test(p)) {
      manualReads.push(p); return route.fulfill({ json: { items: [], nextCursor: null } })
    }
    if (p.endsWith('/conversions') && method === 'POST') {
      expect(r.headers().authorization).toMatch(/^Bearer /)
      posted.push(r.postDataJSON())
      if (lost > 0) { lost--; return route.abort('failed') }
      return route.fulfill({ json: { id: 'conversion1' } })
    }
    if (p.endsWith('/funding-preview')) {
      const body = r.postDataJSON(); previews.push(body); expect(body).not.toHaveProperty('autoFx')
      expect(body).not.toHaveProperty('fxQuoteId')
      expect(p).toContain(body.timeInForce === 'GTC' ? '/spot-limit-orders/' : '/spot-orders/')
      if (options.unavailable) return route.fulfill({ status: 409, json: { code: 'AUTO_FX_QUOTE_UNAVAILABLE' } })
      const quote = { mode: 'market_cross_reference', id: `quote${previews.length}`, rate: '0.0007', feeRate: '0.002', sourceAt: new Date().toISOString(), expiresAt: new Date(Date.now() + (options.expired ? -1000 : 120000)).toISOString() }
      const execution = body.timeInForce === 'GTC' ? { limitPrice: body.limitPrice } : { estimatedFilledQuantity: '1', unfilledQuantity: '0', sourceAt: quote.sourceAt }
      return route.fulfill({ json: { productRuleId: body.productRuleId, currency: 'USD', ...execution, cashAmount: '11.047', availableAmount: '10', shortfall: options.sufficientQuoteBalance ? '0' : '1.047', fx: !options.sufficientQuoteBalance ? { mode: quote.mode, quoteId: quote.id, fromCurrency: 'KRW', toCurrency: 'USD', rate: quote.rate, feeRate: quote.feeRate, sourceAvailable: options.insufficient ? '1000' : '100000', requiredDebitAmount: '1500', feeAmount: '3', creditedAmount: '1.047', sourceAt: quote.sourceAt, expiresAt: quote.expiresAt, sourceSufficient: !options.insufficient } : null } })
    }
    if ((p.endsWith('/spot-orders') || p.endsWith('/spot-limit-orders')) && method === 'POST') {
      orderBodies.push(r.postDataJSON())
      expect(p.endsWith('/spot-limit-orders')).toBe(r.postDataJSON().timeInForce === 'GTC')
      if (options.capExceeded) return route.fulfill({ status: 409, json: { code: 'AUTO_FX_DEBIT_LIMIT_EXCEEDED' } })
      if (lost > 0) { lost--; return route.abort('failed') }
      return route.fulfill({ json: { id: 'order1', ...r.postDataJSON(), status: 'filled', requestedQuantity: '1', filledQuantity: '1', cancelledQuantity: '0', createdAt: new Date().toISOString(), conversion: { id: 'autofx1', fromCurrency: 'KRW', toCurrency: 'USD', debitedAmount: '1490', feeAmount: '3', creditedAmount: '1.0409' } } })
    }
    return route.fallback()
  })
  await page.goto(`/competitions/trade?contest=${contestId}`)
  await expect(page.getByRole('form', { name: '대회 일반매매 주문' })).toBeVisible()
  return { posted, orderBodies, previews, manualReads, quoteReads }
}
async function openAuto(page: Page) {
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

test('the trading workspace omits manual conversion and balance history in both modes', async ({ page }) => {
  const f = await fxFixture(page)
  for (const mode of ['일반 매매', '선물 매매']) {
    await page.getByRole('navigation', { name: '매매 방식' }).getByRole('button', { name: mode }).click()
    await expect(page.getByRole('form', { name: mode === '일반 매매' ? '대회 일반매매 주문' : '대회 선물 주문' })).toBeVisible()
    for (const removed of ['대회 계좌 관리', '통화별 잔액', '잔액 변동 내역', '환전하기', '환전 내역']) {
      await expect(page.getByText(removed, { exact: true })).toHaveCount(0)
    }
    await expect(page.getByRole('button', { name: '환전 결과 확인' })).toHaveCount(0)
  }
  expect(f.manualReads).toEqual([])
  expect(f.quoteReads).toEqual([])
  expect(f.posted).toEqual([])
})

test('only explicitly retries the previous manual conversion with its original body', async ({ page }) => {
  const f = await fxFixture(page, { lost: true })
  const body = { clientKey: 'previous-key', quoteId: 'quote1', sourceAmount: '1500', mode: 'market_reference' }
  const key = `orne:arena:fx-pending:a0000000-0000-0000-0000-000000000001:${contestId}`
  await page.evaluate(({ key, body }) => sessionStorage.setItem(key, JSON.stringify({ body, preview: { ...body } })), { key, body })
  await page.reload()
  const retry = page.getByRole('button', { name: '환전 결과 확인' })
  await expect(retry).toBeVisible()
  expect(f.posted).toEqual([])
  await retry.click()
  await expect(page.getByRole('alert').filter({ hasText: /연결/ })).toBeVisible({ timeout: 10_000 })
  await page.reload()
  await retry.click()
  await expect(page.getByText('이전 환전이 완료되었어요.')).toBeVisible()
  expect(f.posted).toEqual([body, body, body, body])
  expect(await page.evaluate(key => sessionStorage.getItem(key), key)).toBeNull()
  expect(f.manualReads).toEqual([])
})

test('missing auto FX quote leaves the order unsubmitted', async ({ page }) => {
  const options = { unavailable: true }
  const f = await fxFixture(page, options)
  await openAuto(page)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('사용할 수 있는 환율 견적이 없습니다')
  await expect(page.getByRole('button', { name: '주문', exact: true })).toBeDisabled()
  expect(f.orderBodies).toEqual([])
  options.unavailable = false
  await page.getByRole('button', { name: '견적 다시 확인' }).click()
  await expect(page.getByRole('button', { name: '주문', exact: true })).toBeEnabled()
  expect(f.previews[0].clientKey).toEqual(f.previews.at(-1)?.clientKey)
  expect(f.quoteReads).toEqual([])
  expect(f.previews).toHaveLength(2)
})

test('confirming an order authorizes the shown KRW cap and preserves the body on retry', async ({ page }) => {
  const f = await fxFixture(page, { lost: true }); await openAuto(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('원화 최대 출금액1,500원')
  await expect(dialog).toContainText('포함된 환전 수수료3원')
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await expect(dialog.getByRole('combobox')).toHaveCount(0)
  expect(f.orderBodies).toEqual([])
  await page.getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('button', { name: '매수 주문 다시 보내기' })).toBeVisible({ timeout: 10_000 })
  await page.reload(); await page.getByRole('button', { name: '매수 주문 다시 보내기' }).click()
  await expect(page.getByRole('button', { name: '매수 주문 다시 보내기' })).toHaveCount(0)
  await expect(page.getByRole('form', { name: '대회 일반매매 주문' })).not.toContainText('자동환전 1490 KRW 출금')
  expect(f.orderBodies).toHaveLength(4); expect(new Set(f.orderBodies.map(body => JSON.stringify(body))).size).toBe(1); expect(f.orderBodies[0].autoFx).toEqual({ quoteId: 'quote1', maxDebitAmount: '1500' })
  expect(f.posted).toEqual([]); expect(f.previews).toHaveLength(1); expect(f.previews[0].clientKey).toBe(f.orderBodies[0].clientKey)
})

for (const option of ['expired', 'insufficient'] as const) test(`auto FX rejects ${option} estimate without enabling submission`, async ({ page }) => {
  const f = await fxFixture(page, { [option]: true }); await openAuto(page)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(option === 'expired' ? '만료' : '잔액이 부족')
  await expect(page.getByRole('button', { name: '주문', exact: true })).toBeDisabled(); expect(f.orderBodies).toEqual([])
})

test('funding in the order currency skips FX entirely', async ({ page }) => {
  const f = await fxFixture(page, { sufficientQuoteBalance: true })
  await openAuto(page)
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.orderBodies.length).toBe(1)
  expect(f.previews).toHaveLength(1)
  expect(f.quoteReads).toEqual([])
  expect(f.orderBodies[0]).not.toHaveProperty('autoFx')
})

test('a changed debit limit needs a fresh quote and a new confirmation', async ({ page }) => {
  const options = { capExceeded: true }
  const f = await fxFixture(page, options)
  await openAuto(page)
  const dialog = page.getByRole('dialog'), submit = dialog.getByRole('button', { name: '주문', exact: true })
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('한도')
  await expect(submit).toBeDisabled()
  options.capExceeded = false
  await dialog.getByRole('button', { name: '견적 다시 확인' }).click()
  await expect(submit).toBeEnabled()
  expect(f.orderBodies).toHaveLength(1)
  await submit.click()
  await expect.poll(() => f.orderBodies.length).toBe(2)
  expect(f.orderBodies[1].clientKey).not.toBe(f.orderBodies[0].clientKey)
  expect(f.orderBodies[1].autoFx).toEqual({ quoteId: 'quote2', maxDebitAmount: '1500' })
})


test('a USD limit buy uses the reservation preview and confirms its exact KRW cap', async ({ page }) => {
  const f = await fxFixture(page)
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel(/^주문가격/).fill('11.123456789')
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('원화 최대 출금액1,500원')
  await expect(dialog.getByTitle('11.123456789')).toHaveText('$11.12')
  await expect(dialog.getByTitle('11.047')).toHaveText('$11.05')
  await expect(dialog).not.toContainText('예상 체결')
  expect(f.orderBodies).toHaveLength(0)
  await dialog.getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.orderBodies.length).toBe(1)
  expect(f.orderBodies[0]).toEqual({ ...f.previews[0], autoFx: { quoteId: 'quote1', maxDebitAmount: '1500' } })
  expect(f.previews[0]).toMatchObject({ timeInForce: 'GTC', limitPrice: '11.123456789' })
  expect(f.quoteReads).toEqual([])
})
