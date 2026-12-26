// New server fields: halted holdings and share splits. Without the fields the screens stay as before.
import { test, expect, type Page } from '@playwright/test'
import { api, fixture, product } from './personal-order-fixture'
import { arenaAccount, arenaContest, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'

const haltedAt = '2026-12-24T06:00:00Z', priceAt = '2026-12-24T06:30:00Z'
const priceNote = '정지 직전 가격이에요 (12월 24일 15:30 기준)'
const totalNote = '거래가 정지된 종목은 정지 직전 가격으로 계산했어요.'
const rankNote = '거래가 정지된 종목은 정지 직전 가격으로 계산한 순위예요.'

const expectHalted = async (page: Page, width: number) => {
  if (width !== 390) return expect(page.getByRole('region', { name: '보유 수익률' })).toContainText(`거래 정지 ${priceNote}`)
  await expect(page.locator('.halted-badge').first()).toHaveText('거래 정지')
  await expect(page.locator('.halted-note').first()).toHaveText(priceNote)
}

async function practice(page: Page, halted: boolean, width: number) {
  await fixture(page, { fill: 'full' })
  const position = { marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', currency: 'USDT', unit: 'contract', quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '100' }
  await page.route(`${api}/me/personal-account/valuation*`, route => route.fulfill({ json: { items: [{ position, status: 'available', reason: null,
    value: { netProceeds: '190', unrealizedNet: '-10', netReturnPercent: '-5' }, reporting: null,
    ...(halted && { evidence: { valuationBasis: 'pre_halt', haltedAt, sourceAt: priceAt, observedSaleQuantity: '0' } }) }], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/valuation-summary*`, route => route.fulfill({ json: { evaluatedAt: priceAt, currency: 'KRW', positionCount: 1, status: 'available',
    netProceedsKrw: '270000', remainingBasisKrw: '280000', unrealizedNetKrw: '-10000', netReturnPercent: '-3.57', ...(halted && { haltedQuoteAt: priceAt }) } }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/practice')
}

for (const width of [390, 1440]) test(`practice marks a halted holding and its total only when the server says so (${width}px)`, async ({ page }) => {
  await practice(page, true, width)
  await expectHalted(page, width)
  await expect(page.getByText(totalNote).first()).toBeVisible()
  await expect(page.getByText('지연', { exact: true })).toHaveCount(0)
})

test('practice without halt fields shows no badge or note', async ({ page }) => {
  await practice(page, false, 1440)
  await expect(page.locator('[aria-label="보유 수익률"] li')).toHaveCount(1)
  await expect(page.getByText('거래 정지')).toHaveCount(0)
  await expect(page.getByText(totalNote)).toHaveCount(0)
})

/** A phone has a tab for the orders; beside the chart they are in the ticket. */
const openOrders = (page: Page, width: number) => (width === 390 ? page.getByRole('tab', { name: '주문 내역' }) : page.getByRole('button', { name: '내역', exact: true })).click()

async function arena(page: Page, fresh: boolean, width: number) {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  await page.route('https://api.orne.test/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const contest = { ...arenaContest, ...(fresh && { exitRule: 'sell_until_done_v1' }) }
    if (path === `/competitions/${contestId}`) return route.fulfill({ json: contest })
    if (path === '/competitions/current') return route.fulfill({ json: { competition: contest } })
    if (!path.startsWith(`/me/competitions/${contestId}/`)) return route.fallback()
    if (path.endsWith('/spot-positions')) return route.fulfill({ json: { items: [{ ...arenaProduct, productRuleId: arenaProduct.id, quantity: '10', reservedQuantity: '0', availableQuantity: '10' }], nextCursor: null } })
    if (path.endsWith('/net-liquidation')) return route.fulfill({ json: { competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW', evaluatedAt: priceAt,
      valuation: { status: 'available', reason: null, equityKrw: '100000000', currencies: [], exits: [{ ruleId: arenaProduct.id, marketId: arenaProduct.marketId, quantity: '10', currency: 'USDT', kind: 'spot', exitSide: 'sell', exitFee: '0', exitPrice: '100', netProceeds: '1000',
        ...(fresh && { valuationBasis: 'pre_halt', haltedAt, sourceAt: priceAt }) }] } } })
    if (path.endsWith('/leaderboard')) return route.fulfill({ json: { items: [], mine: null, eligibleCount: 1, evaluatedCount: 1, nextOffset: null, status: 'available', reason: null, provisional: false, evaluatedAt: priceAt, ...(fresh && { haltedQuoteAt: priceAt }) } })
    // The server may still send the removed stop-loss / take-profit fields.
    if (path.endsWith('/spot-limit-orders')) return route.fulfill({ json: [{ id: 'l1', sequence: 1, productRuleId: arenaProduct.id, side: 'BUY', quantity: '1', remainingQuantity: '1', filledQuantity: '0', cancelledQuantity: '0', limitPrice: '90', currency: 'USDT', status: 'open', expiresAt: '2026-12-31T15:00:00Z', createdAt: priceAt,
      attachedExit: { mode: 'percent', currency: 'USDT', stopLoss: '3', takeProfit: '5', status: 'awaiting_fill', legs: [{ conditionId: 'x1', status: 'armed', quantity: '1', triggerKind: null, iocOrderId: null }] } }] })
    if (path.endsWith('/account')) return route.fulfill({ json: arenaAccount })
    return route.fallback()
  })
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/arena/trade?contest=${contestId}`)
}

for (const width of [390, 1440]) test(`Arena marks the halted holding, its total and rank, and ignores removed exit fields (${width}px)`, async ({ page }) => {
  let exitReads = 0
  page.on('request', request => { if (request.url().includes('exit-orders')) exitReads++ })
  await arena(page, true, width)
  await expectHalted(page, width)
  await expect(page.getByText(totalNote)).toHaveCount(1)
  await expect(page.getByText(rankNote)).toBeVisible()
  await openOrders(page, width)
  await expect(page.getByRole('button', { name: '주문 취소' })).toBeVisible()
  await expect(page.getByText(/손절|익절|조건 주문|조건 취소/)).toHaveCount(0)
  expect(exitReads).toBe(0)
})

test('Arena without the new fields keeps the existing wording', async ({ page }) => {
  await arena(page, false, 1440)
  await expect(page.locator('[aria-label="보유 수익률"] li')).toHaveCount(1)
  await expect(page.getByText('거래 정지')).toHaveCount(0)
  await expect(page.getByText(totalNote)).toHaveCount(0)
  await expect(page.getByText(rankNote)).toHaveCount(0)
})

const cancelledNote = '주식 수가 바뀌어 주문이 취소됐어요. 새 가격으로 다시 걸어 주세요.'
const remainderNote = '주식 수가 바뀌고 남은 수량을 정지 직전 가격으로 팔았어요.'
const splitRow = () => ({ id: 's1', kind: 'adjustment', marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', assetId: 'samsung', productRuleId: arenaProduct.id, currency: 'USDT', unit: 'contract', oldShares: 20, newShares: 1,
  beforeQuantity: '45', afterQuantity: '2', remainderQuantity: '5', remainderAmount: '51.5', remainderExecutionId: 'e2', realizedNet: '-3', realizedNetKrw: null, adjustedAt: new Date(Date.now() - 60_000).toISOString() })
const splitLine = '주식 20주가 1주로 합쳐졌어요. 수량과 평균 단가가 바뀌었고 남은 5주는 정지 직전 가격으로 팔았어요.'

for (const width of [390, 1440]) test(`practice shows a split on the holding, the cancelled order and the sold remainder (${width}px)`, async ({ page }) => {
  await fixture(page, { fill: 'full' })
  const order = { id: 'o1', sequence: 1, clientKey: 'k', productId: product.id, currency: 'USDT', side: 'BUY', type: 'limit', status: 'cancelled', reason: 'SPLIT_ADJUSTED', quantity: '1', filledQuantity: '0', remainingQuantity: '0', cancelledQuantity: '1', limitPrice: '90', createdAt: priceAt }
  await page.route(`${api}/me/personal-account/orders?*`, route => route.fulfill({ json: { items: [order], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/split-adjustments`, route => route.fulfill({ json: { items: [splitRow()] } }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/practice')
  await expect(page.getByText(splitLine).first()).toBeVisible()
  await openOrders(page, width)
  await expect(page.getByText(cancelledNote).first()).toBeVisible()
  await expect(page.getByRole('tab', { name: /체결 내역/ })).toHaveCount(0)
  await expect(page.getByText(remainderNote).first()).toBeVisible()
  await expect(page.getByText(/51\.5/).first()).toBeVisible()
})

test('a pushed split notice and a resync read the adjustments again; a server without them is asked once', async ({ page }) => {
  await fixture(page, { fill: 'full' })
  let reads = 0, present = true
  await page.route(`${api}/me/personal-account/split-adjustments`, route => { reads++; return present ? route.fulfill({ json: { items: reads > 1 ? [splitRow()] : [] } }) : route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } }) })
  await page.route(`${api}/site-status`, route => route.fulfill({ json: { items: [], nextBefore: null, status: 'unavailable', reasons: [], capabilities: { privateSocket: 1 } } }))
  let push = (_: Record<string, unknown>) => {}
  await page.routeWebSocket(/\/api\/v1\/ws/, ws => {
    const send = (value: unknown) => ws.send(JSON.stringify(value))
    push = value => send({ v: 1, type: 'private', topic: 'personal', ...value })
    ws.onMessage(raw => { const message = JSON.parse(String(raw)); if (message.id) send({ v: 1, type: 'ok', re: message.id }) })
    send({ v: 1, type: 'hello' })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/practice')
  await expect(page.locator('[aria-label="보유 수익률"] li')).toHaveCount(1)
  await page.waitForTimeout(1500)
  let before = reads
  expect(before).toBeGreaterThan(0)
  push({ event: 'financial', data: { kind: 'spot_split' } })
  await expect.poll(() => reads).toBeGreaterThan(before)
  await expect(page.getByText(splitLine).first()).toBeVisible()
  await page.waitForTimeout(500); before = reads
  push({ event: 'resync' })
  await expect.poll(() => reads).toBeGreaterThan(before)

  present = false; reads = 0
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.reload()
  await expect(page.locator('[aria-label="보유 수익률"] li')).toHaveCount(1)
  await page.waitForTimeout(1500)
  push({ event: 'resync' })
  await page.waitForTimeout(1000)
  expect(reads).toBe(1)
  expect(errors).toEqual([])
  await expect(page.getByText(splitLine)).toHaveCount(0)
})

for (const width of [390, 1440]) test(`Arena shows the same split wording and values the halted holding from the server (${width}px)`, async ({ page }) => {
  await arena(page, true, width)
  const path = `https://api.orne.test/api/v1/me/competitions/${contestId}`
  await page.route(`${path}/split-adjustments`, route => route.fulfill({ json: { items: [splitRow()] } }))
  await page.route(`${path}/spot-positions*`, route => route.fulfill({ json: { items: [{ ...arenaProduct, productRuleId: arenaProduct.id, quantity: '2', reservedQuantity: '0', availableQuantity: '2' }], nextCursor: null } }))
  const execution = { productRuleId: arenaProduct.id, currency: 'USDT', executedAt: priceAt }
  await page.route(`${path}/spot-executions*`, route => route.fulfill({ json: { items: [{ ...execution, id: 'e1', sequence: 1, side: 'buy', quantity: '45', cashAmount: '900' }, { ...execution, id: 'e2', sequence: 2, side: 'sell', quantity: '5', cashAmount: '51.5' }], nextCursor: null } }))
  const row = { productRuleId: arenaProduct.id, code: arenaProduct.code, marketId: arenaProduct.marketId, instrumentId: arenaProduct.instrumentId, unit: 'contract', currency: 'USDT', filledQuantity: '0', remainingQuantity: '0', cancelledQuantity: '0', limitPrice: null, worstPrice: null, executionId: null, createdAt: priceAt }
  await page.route(`${path}/spot-order-history*`, route => route.fulfill({ json: { items: [
    { ...row, orderId: 'l1', type: 'limit', side: 'buy', status: 'cancelled', requestedQuantity: '1', cancelledQuantity: '1', limitPrice: '90', reason: 'SPLIT_ADJUSTED' },
    { ...row, orderId: 'e2', type: 'direct', side: 'sell', status: 'filled', requestedQuantity: '5', filledQuantity: '5', executionId: 'e2', reason: 'SPLIT_REMAINDER' }], nextCursor: null } }))
  await page.reload()
  await expect(page.getByText(splitLine).first()).toBeVisible()
  // Cost 900 less the sold ninth is 800; the server values the holding at 1,000 whatever 100 × 2 gives.
  await expect(page.locator(width === 390 ? '.mobile-holdings li' : '[aria-label="보유 수익률"] li').first()).toContainText('+200')
  await openOrders(page, width)
  await expect(page.getByText(cancelledNote).first()).toBeVisible()
  await expect(page.getByText(remainderNote).first()).toBeVisible()
  // Only the order that filled opens a trade.
  await expect(page.getByRole('button', { name: '상세보기', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /매도 체결 상세$/ })).toHaveCount(1)
})

