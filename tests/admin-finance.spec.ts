import { test, expect, type Page } from '@playwright/test'
import { adminSession } from './admin-fixture'
const competitionId = 'a0000000-0000-0000-0000-000000000010', ruleId = 'a0000000-0000-0000-0000-000000000011', marginId = 'a0000000-0000-0000-0000-000000000012', eventId = 'a0000000-0000-0000-0000-000000000013'
const source = { policyId: 'fixture-policy', sourceKey: 'fixture:BTCUSDT', origin: 'provider' }
const binding = { competitionId, ruleId, source, kind: 'funding_settlement', currency: 'USDT' }
const receipt = { id: eventId, marginId, rateType: 'Regular', settlementAt: '2026-11-01T00:00:00Z', appliedDelta: '-0.000000000000000001', balanceAfter: '1.123456789012345678', liquidationRequired: false }
const closeReceipt = { competitionId, marginId, participantId: 'participant-server', id: eventId, triggerId: 'trigger-server', closedAt: '2026-11-01T00:00:00Z', currency: 'USDT', quantity: '1.000000000000000001', price: '101', pricePnl: '-10', unpaidFunding: '0.001', fee: '0.1', marginBefore: '9', returnedAmount: '0', excessLoss: '1.101', kind: 'price_liquidation' }
async function finance(page: Page, onWrite?: (path: string, body: Record<string, unknown>, index: number) => { status?: number; json: unknown } | 'abort') {
  await adminSession(page)
  const writes: { path: string; body: Record<string, unknown> }[] = [], reads: URL[] = []
  await page.route('https://api.orne.test/api/v1/admin/**', route => {
    const r = route.request(), u = new URL(r.url()), path = u.pathname
    if (path.endsWith('/session')) return route.fallback()
    if (r.method() === 'POST') {
      const body = r.postDataJSON(); writes.push({ path, body })
      const result = onWrite?.(path, body, writes.length)
      if (result === 'abort') return route.abort('failed')
      return route.fulfill(result ?? { json: { operationStage: 'evidence_import', observationIds: [eventId] } })
    }
    reads.push(u)
    if (path.endsWith('/competitions')) return route.fulfill({ json: { items: [{ id: competitionId, name: '금융 검증 대회', status: 'running', startsAt: '2026-11-01T00:00:00Z', version: 0 }], nextCursor: null } })
    if (path.endsWith('/perpetual-products')) return route.fulfill({ json: { items: [{ id: ruleId, code: 'BTC-PERP', currency: 'USDT', costSourceConfigured: true }], nextCursor: null } })
    if (path.endsWith('/funding-evidence')) return route.fulfill({ json: { binding, items: [{ id: eventId, sourceEventId: 'funding-1', rate: '-0.000000000000000001', settlementAt: '2026-11-01T00:00:00Z', inventoryDeclared: false, confirmationReference: null }], nextCursor: null } })
    if (path.endsWith('/dividend-windows')) return route.fulfill({ json: { items: [{ id: eventId, source_event_id: 'dividend-1', revision: 2, status: 'scheduled', settlement_at: '2026-11-08T00:00:00Z' }], nextCursor: null } })
    if (path.endsWith('/funding-settlements')) return route.fulfill({ json: { competitionId, participantId: 'participant-server', marginId, currency: 'USDT', items: [{ ...receipt, rateType: u.searchParams.has('afterEventId') ? 'Special' : 'Regular' }], nextEventCursor: u.searchParams.has('afterEventId') ? null : eventId } })
    if (path.endsWith('/liquidations')) return writes.some(w => w.path.endsWith('/liquidations/commands')) ? route.fulfill({ json: closeReceipt }) : route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } })
    return route.fulfill({ status: 500, json: { code: 'UNEXPECTED_FINANCE_REQUEST' } })
  })
  await page.goto('/admin/finance'); await page.getByRole('button', { name: '대회 선택', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '선택', exact: true }).click()
  return { writes, reads }
}
async function selectProduct(page: Page) { await page.getByRole('button', { name: '상품 선택', exact: true }).click(); await expect(page.getByRole('heading', { name: 'BTC-PERP' })).toBeVisible() }
async function confirm(page: Page) { await page.getByLabel('처리 사유', { exact: true }).fill('원천 근거 확인'); await page.getByRole('button', { name: '확인하고 적용' }).click() }
async function fillEvidence(page: Page, special = false) {
  const fields = { '원천 이벤트 ID': special ? 'special-1' : 'regular-1', '펀딩률': '-0.000000000000000001', ...(special ? { '정산 시각': '2026-11-01T08:00:00+09:00' } : { '기간 시작': '2026-11-01T00:00:00.000001Z', '기간 종료': '2026-11-01T00:00:00.000002Z' }), '원천 시각': '2026-11-01T00:00:01Z', '수신 시각': '2026-11-01T00:00:02Z' }
  for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value)
}
test('regular and special evidence preserve signed decimals and explicit times without monetary posting', async ({ page }) => {
  const { writes } = await finance(page); await selectProduct(page)
  await fillEvidence(page); await page.getByRole('button', { name: '관측값 목록에 추가' }).click()
  await page.getByRole('button', { name: '원자료 등록 내용 확인' }).click()
  await expect(page.getByRole('dialog')).toContainText('-0.000000000000000001'); expect(writes).toHaveLength(0)
  await confirm(page); await expect(page.getByRole('dialog')).toContainText('재고 확정이나 금액 정산은 실행하지 않았습니다')
  expect(writes[0].body).toMatchObject({ action: 'import-regular', competitionId, data: { productRuleId: ruleId, ...source, observations: [{ sourceEventId: 'regular-1', rateType: 'Regular', rate: '-0.000000000000000001', periodStart: '2026-11-01T00:00:00.000001Z', periodEnd: '2026-11-01T00:00:00.000002Z' }] } })
  await page.getByRole('dialog').getByRole('button', { name: '닫기', exact: true }).click()
  await page.getByRole('button', { name: '특별 펀딩', exact: true }).click(); await fillEvidence(page, true)
  await page.getByRole('button', { name: '관측값 목록에 추가' }).click(); await page.getByRole('button', { name: '원자료 등록 내용 확인' }).click(); await confirm(page)
  await expect(page.getByRole('dialog')).toContainText('펀딩 원자료 등록 결과')
  expect(writes[1].body).toMatchObject({ action: 'import-special', data: { observations: [{ rateType: 'Special', settlementAt: '2026-11-01T08:00:00+09:00' }] } })
  const event = (writes[1].body.data as { observations: Record<string, unknown>[] }).observations[0]
  expect(Object.keys(event).sort()).toEqual(['rate','rateType','receivedAt','settlementAt','sourceAt','sourceEventId'])
  expect(writes.every(w => w.path.endsWith('/funding-evidence/commands'))).toBe(true)
})
test('inventory absence requires an explicit choice and sends null with a source confirmation', async ({ page }) => {
  const { writes } = await finance(page, () => ({ json: { regularEvidenceId: eventId, specialEvidenceId: null, confirmationReference: 'provider inventory' } }))
  await selectProduct(page); await page.getByRole('button', { name: '확정 대상으로 선택' }).click()
  await page.getByLabel('확인 근거', { exact: true }).fill('provider inventory')
  await page.getByRole('button', { name: '증거 구성 확정 내용 확인' }).click(); expect(writes).toHaveLength(0); await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('특별 펀딩 존재 여부', { exact: true }).selectOption('absent'); await page.getByRole('button', { name: '증거 구성 확정 내용 확인' }).click()
  await expect(page.getByRole('dialog')).toContainText('특별 펀딩 없음으로 확정'); await confirm(page)
  await expect(page.getByRole('dialog')).toContainText('증거금 정산은 별도')
  expect(writes[0].body).toMatchObject({ action: 'seal', data: { productRuleId: ruleId, ...source, regularEvidenceId: eventId, specialEvidenceId: null, confirmationReference: 'provider inventory' } })
})
test('dividend cancellation uses the selected revision and explicit null without paying cash', async ({ page }) => {
  const { writes } = await finance(page, () => ({ json: { id: eventId, revision: 3, status: 'cancelled', settlementAt: null } }))
  await page.getByRole('button', { name: '배당 일정', exact: true }).click(); await selectProduct(page)
  await page.getByRole('button', { name: '정정 또는 취소' }).click(); await page.getByLabel('공지 상태').selectOption('cancelled')
  await expect(page.getByLabel('정산 시각', { exact: true })).toHaveCount(0)
  await page.getByLabel('원천 시각', { exact: true }).fill('2026-11-01T00:00:01Z'); await page.getByLabel('수신 시각', { exact: true }).fill('2026-11-01T00:00:02Z')
  await page.getByRole('button', { name: '일정 기록 내용 확인' }).click(); await expect(page.getByRole('dialog')).toContainText('fixture-policy'); await confirm(page)
  await expect(page.getByRole('dialog')).toContainText('배당 금액 지급이나 과거 체결 변경은 실행하지 않았습니다')
  expect(writes[0].body).toMatchObject({ action: 'revise', competitionId, productRuleId: ruleId, ...source, data: { sourceEventId: 'dividend-1', revision: 3, status: 'cancelled', settlementAt: null } })
})
test('funding page cursor preserves same-time events and partial settlement is not displayed as complete', async ({ page }) => {
  const { writes, reads } = await finance(page, () => ({ json: { competitionId, marginId, participantId: 'participant-server', currency: 'USDT', items: [receipt], settledThrough: '2026-11-01T00:00:00Z', requestedThroughComplete: false, liquidationRequired: true } }))
  await page.getByRole('button', { name: '펀딩 정산', exact: true }).click(); await page.getByLabel('격리 증거금 ID', { exact: true }).fill(marginId); await page.getByRole('button', { name: '대상 확인' }).click()
  await expect(page.getByRole('cell', { name: '-0.000000000000000001', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '다음 정산' }).click(); await expect(page.getByRole('cell', { name: /Special/ })).toBeVisible()
  expect(reads.some(u => u.searchParams.get('afterEventId') === eventId && !u.searchParams.has('after'))).toBe(true)
  await page.getByLabel('정산 요청 종료 시각').fill('2026-11-01T01:00:00Z'); await page.getByRole('button', { name: '펀딩 정산 내용 확인' }).click(); await confirm(page)
  await expect(page.getByRole('dialog')).toContainText('요청 범위 일부만 정산됐습니다'); await expect(page.getByRole('dialog')).toContainText('청산이 필요합니다')
  expect(writes[0].body).toMatchObject({ action: 'settle', competitionId, data: { marginId, through: '2026-11-01T01:00:00Z' } })
  expect(Object.keys(writes[0].body.data as object).sort()).toEqual(['marginId','through'])
  await page.screenshot({ path: '/tmp/orne-admin-funding-partial.png' })
})
test('liquidation keeps a lost command across reload and exposes exact receipt instead of client prices', async ({ page }) => {
  const { writes } = await finance(page, (_, __, n) => n === 1 ? 'abort' : { json: closeReceipt })
  await page.getByRole('button', { name: '청산', exact: true }).click(); await page.getByLabel('격리 증거금 ID', { exact: true }).fill(marginId); await page.getByRole('button', { name: '대상 확인' }).click()
  await page.getByLabel('청산 근거').selectOption('price'); await expect(page.getByText(/이 응답만으로 청산 가능 여부/)).toBeVisible()
  await page.getByRole('button', { name: '청산 요청 내용 확인' }).click(); expect(writes).toHaveLength(0); await confirm(page)
  await expect(page.getByRole('alert')).toContainText('응답을 확인하지 못했습니다'); await page.reload()
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click(); await expect(page.getByRole('dialog')).toContainText('청산 영수증')
  expect(writes).toHaveLength(2); expect(writes[1]).toEqual(writes[0]); expect(writes[0].body.data).toEqual({ marginId })
  expect(writes[0].body.action).toBe('close-price')
  await expect(page.getByRole('dialog')).toContainText('1.101'); await expect(page.getByRole('dialog')).toContainText('1.000000000000000001')
  await page.screenshot({ path: '/tmp/orne-admin-liquidation-receipt.png' })
})
test('missing stored trigger rejects liquidation and never displays a successful receipt', async ({ page }) => {
  const { writes } = await finance(page, () => ({ status: 409, json: { code: 'LIQUIDATION_NOT_REQUIRED' } }))
  await page.getByRole('button', { name: '청산', exact: true }).click(); await page.getByLabel('격리 증거금 ID', { exact: true }).fill(marginId); await page.getByRole('button', { name: '대상 확인' }).click()
  await page.getByRole('button', { name: '청산 요청 내용 확인' }).click(); await confirm(page); await expect(page.getByRole('alert')).toContainText('LIQUIDATION_NOT_REQUIRED')
  await expect(page.getByRole('button', { name: '같은 요청으로 결과 확인' })).toBeDisabled(); expect(writes[0].body.action).toBe('close-funding')
  await expect(page.getByText('서버가 반환한 청산 영수증입니다.', { exact: false })).toHaveCount(0)
})

test('new dividend announcement keeps source binding and timezone precision and review does not submit early', async ({ page }) => {
  const { writes } = await finance(page, () => ({ json: { id: eventId, startsAt: '2026-11-08T00:30:00Z', endsAt: '2026-11-08T01:01:00Z' } }))
  await page.getByRole('button', { name: '배당 일정', exact: true }).click(); await selectProduct(page)
  await page.getByLabel('원천 이벤트 ID', { exact: true }).fill('new-announcement')
  await page.getByLabel('정산 시각', { exact: true }).fill('2026-11-08T10:00:00.123456+09:00')
  await page.getByLabel('원천 시각', { exact: true }).fill('2026-11-01T00:00:00Z'); await page.getByLabel('수신 시각', { exact: true }).fill('2026-11-01T00:00:01Z')
  await page.getByRole('button', { name: '일정 기록 내용 확인' }).click(); expect(writes).toHaveLength(0)
  await expect(page.getByRole('dialog')).toContainText('2026-11-08T10:00:00.123456+09:00')
  await confirm(page); await expect(page.getByRole('dialog')).toContainText('배당 일정 기록 결과')
  expect(writes[0].body).toMatchObject({ action: 'announce', competitionId, productRuleId: ruleId, ...source, data: { sourceEventId: 'new-announcement', settlementAt: '2026-11-08T10:00:00.123456+09:00', sourceAt: '2026-11-01T00:00:00Z', receivedAt: '2026-11-01T00:00:01Z' } })
  expect(Object.keys(writes[0].body.data as object)).toHaveLength(4)
})
