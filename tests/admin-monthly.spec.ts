import { test, expect, type Page } from '@playwright/test'
import { adminMemberId, adminSession } from './admin-fixture'

const id = 'c0000000-0000-0000-0000-000000000001'
const lineupPrint = 'a'.repeat(64), approvalPrint = 'b'.repeat(64)
const publishAt = '2026-12-30T00:00:00.000Z'
const month = { id, name: '2027년 1월 대회', status: 'draft', startsAt: '2026-12-31T15:00:00Z', endsAt: '2027-01-31T15:00:00Z', timeZone: 'Asia/Seoul', initialCapital: '100000000' }
const products = Array.from({ length: 24 }, (_, i) => ({ code: `rule-${i}`, assetId: `asset-${i}`, name: `종목 ${i}`, marketId: `market-${i}`, currency: i < 3 ? 'KRW' : 'USD', quantityStep: i < 3 ? '0.01' : '1' }))
type Body = { commandId: string; action: string; competitionId: string; expectedVersion: number; reason: string; data: Record<string, string> }
type Json = Record<string, unknown>
type Server = {
  version: number; registered: boolean; plan: { publishAt: string; approvalCommand: string } | null
  hidePlan: boolean; blockedBy: string | null; terms: Json
  commands: Body[]; previews: Body[]; lineupReads: number
  /** 'lost': applied but the response is lost. 'dropped': never reached the server. */
  answer: (body: Body) => 'ok' | 'lost' | 'dropped' | { status: number; code: string }
}
async function serve(page: Page, initial: Partial<Server> = {}) {
  await adminSession(page)
  const server: Server = { version: 0, registered: false, plan: null, hidePlan: false, blockedBy: null, terms: {}, commands: [], previews: [], lineupReads: 0, answer: () => 'ok', ...initial }
  const contest = () => ({ ...month, version: server.version })
  await page.route('https://api.orne.test/api/v1/admin/competitions**', route => route.fulfill({ json: { items: [contest()], nextCursor: null } }))
  await page.route('https://api.orne.test/api/v1/admin/competitions/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/commands/preview')) {
      const body = route.request().postDataJSON() as Body
      server.previews.push(body)
      return route.fulfill({ json: {
        fingerprint: approvalPrint, version: server.version, action: body.action, data: body.data, latestRegularAt: null,
        terms: {
          id, name: month.name, start: '2026-12-31T15:00:00+00:00', end: '2027-01-31T15:00:00+00:00', capital: { currency: 'KRW', initial_capital: 100000000 },
          spots: products.map(p => ({ code: p.code, asset_id: p.assetId, market_id: p.marketId, currency: p.currency, quantity_step: Number(p.quantityStep) })),
          finalValuation: { method: 'best_bid_v1', max_quote_age_seconds: 300 }, leverage: null, futures: null, observation: null, review: null, roster: null, ...server.terms,
        },
      } })
    }
    if (path.endsWith('/commands')) {
      const body = route.request().postDataJSON() as Body
      server.commands.push(body)
      const answer = server.answer(body)
      if (typeof answer === 'object') return route.fulfill({ status: answer.status, json: { code: answer.code } })
      if (answer === 'dropped') return route.abort('failed')
      server.version += 1
      if (body.action === 'configure-monthly-lineup') server.registered = true
      else server.plan = { publishAt: body.data.publishAt ?? '', approvalCommand: body.commandId }
      return answer === 'lost' ? route.abort('failed') : route.fulfill({ json: contest() })
    }
    if (path.endsWith('/monthly-lineup')) {
      server.lineupReads += 1
      return route.fulfill({ json: {
        fingerprint: lineupPrint, registered: server.registered, finalValuation: server.registered ? 'best_bid_v1' : null,
        items: products.map((p, i) => ({ ...p, registered: server.registered, blockedBy: !server.registered && i === 0 ? server.blockedBy : null })),
        ...(server.hidePlan ? {} : { plan: server.plan }),
      } })
    }
    if (path.endsWith('/spot-products')) return route.fulfill({ json: { items: [], nextCursor: null } })
    return route.fulfill({ json: contest() })
  })
  return server
}
async function open(page: Page) {
  await page.goto('/admin/competitions')
  await page.getByRole('button', { name: '월간 대회 승인', exact: true }).click()
  await expect(page.getByRole('heading', { name: `${month.name} 승인` })).toBeVisible()
}
const step = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
const approveButton = (page: Page) => page.getByRole('button', { name: '승인 내용 확인' })
async function preview(page: Page) {
  await page.getByLabel('공개 시각 (KST)').fill('2026-12-30T09:00')
  await page.getByRole('button', { name: '미리보기', exact: true }).click()
}
async function confirm(page: Page, reason: string) {
  await page.getByLabel('처리 사유').fill(reason)
  await page.getByRole('button', { name: '확인하고 적용' }).click()
}

test('a monthly draft registers the fixed list, previews and approves in order', async ({ page }) => {
  const server = await serve(page)
  await page.goto('/admin/competitions')
  await expect(page.getByRole('button', { name: '월간 대회 승인', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '공개', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '거래 상품', exact: true }).click()
  await expect(page.getByText('월간 대회의 상품은 월간 대회 승인에서 고정 목록으로 등록합니다.')).toBeVisible()
  await expect(page.getByRole('button', { name: '거래 시장 선택' })).toHaveCount(0)

  await page.getByRole('button', { name: '월간 대회 승인', exact: true }).click()
  const table = page.getByRole('table', { name: '월간 대회 고정 종목' })
  await expect(table.getByRole('row')).toHaveCount(25)
  await expect(table.getByRole('row', { name: /종목 0/ })).toContainText('KRW')
  await expect(table.getByRole('row', { name: /종목 0/ })).toContainText('0.01')
  await expect(page.getByLabel('공개 시각 (KST)')).toHaveCount(0)
  await page.getByRole('button', { name: '종목 등록 내용 확인' }).click()
  await expect(page.getByRole('dialog')).toContainText(month.name)
  await expect(page.getByRole('dialog')).toContainText('바꾸거나 지울 수 없습니다')
  expect(server.commands).toHaveLength(0)
  await confirm(page, '1월 종목 등록')
  await expect(step(page, '고정 종목 목록 등록')).toContainText('완료')
  await expect(table).toBeHidden()
  await page.getByText('등록한 24개 종목 보기').click()
  await expect(table.getByRole('row')).toHaveCount(25)
  expect(server.commands[0]).toMatchObject({ action: 'configure-monthly-lineup', competitionId: id, expectedVersion: 0, data: { fingerprint: lineupPrint } })

  await expect(approveButton(page)).toBeDisabled()
  await preview(page)
  const facts = page.getByLabel('승인할 내용')
  await expect(facts).toContainText('24개')
  await expect(facts).toContainText('best_bid_v1, 300초')
  await expect(facts).toContainText('100,000,000')
  expect(server.previews[0]).toMatchObject({ action: 'approve-monthly', competitionId: id, expectedVersion: 1, data: { publishAt } })
  expect(server.previews[0]?.data).not.toHaveProperty('fingerprint')
  await approveButton(page).click()
  await expect(page.getByRole('dialog')).toContainText(month.name)
  await expect(page.getByRole('dialog')).toContainText('대회 이름도 더 이상 바꿀 수 없으니')
  await confirm(page, '1월 대회 승인')
  await expect(step(page, '승인')).toContainText('완료')
  await expect(approveButton(page)).toHaveCount(0)
  expect(server.commands).toHaveLength(2)
  expect(server.commands[1]).toMatchObject({ action: 'approve-monthly', expectedVersion: 1, data: { publishAt, fingerprint: approvalPrint } })
})

const spot = { code: 'rule-0', asset_id: 'asset-0', market_id: 'market-0', currency: 'KRW', quantity_step: 0.01 }
const mismatches: [string, Json, string][] = [
  ['missing end valuation', { finalValuation: null }, '종료 평가가 best_bid_v1·300초가 아닙니다.'],
  ['another valuation age', { finalValuation: { method: 'best_bid_v1', max_quote_age_seconds: 10 } }, '종료 평가가 best_bid_v1·300초가 아닙니다.'],
  ['missing products', { spots: [spot] }, '승인할 종목이 24개여야 하는데 1개입니다.'],
  ['another period', { end: '2027-02-28T15:00:00+00:00' }, '대회 기간이 다르거나 없습니다.'],
  ['futures', { leverage: [{}] }, '선물 설정이 들어 있습니다.'],
]
for (const [name, terms, message] of mismatches) test(`approval is blocked with the reason: ${name}`, async ({ page }) => {
  const server = await serve(page, { version: 1, registered: true, terms })
  await open(page); await preview(page)
  await expect(step(page, '승인').getByRole('alert')).toContainText(message)
  await expect(approveButton(page)).toBeDisabled()
  expect(server.commands).toHaveLength(0)
})

test('approval is blocked when the server cannot say whether the contest is already approved', async ({ page }) => {
  await serve(page, { version: 1, registered: true, hidePlan: true })
  await open(page); await preview(page)
  await expect(step(page, '승인').getByRole('alert')).toContainText('이미 승인됐는지 확인할 수 없습니다')
  await expect(approveButton(page)).toBeDisabled()
})

test('a stale quote blocks registration and an opening after the start is not sent', async ({ page }) => {
  const server = await serve(page, { blockedBy: 'SIMULATION_QUOTE_STALE' })
  await open(page)
  await expect(page.getByRole('row', { name: /종목 0/ })).toContainText('호가가 오래됐습니다')
  await expect(page.getByRole('button', { name: '종목 등록 내용 확인' })).toBeDisabled()
  server.registered = true
  await page.getByRole('button', { name: '목록 다시 불러오기' }).click()
  await page.getByLabel('공개 시각 (KST)').fill('2027-01-01T00:01')
  await page.getByRole('button', { name: '미리보기', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('대회 시작보다 늦을 수 없습니다')
  expect(server.previews).toHaveLength(0)
})

test('lost responses are settled by reading the server, not by sending again', async ({ page }) => {
  const server = await serve(page, { answer: () => 'lost' })
  await open(page)
  await page.getByRole('button', { name: '종목 등록 내용 확인' }).click()
  await confirm(page, '1월 종목 등록')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('응답을 확인하지 못했습니다')
  await page.reload()
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(server.commands).toHaveLength(1)

  await page.getByRole('button', { name: '월간 대회 승인', exact: true }).click()
  await expect(step(page, '고정 종목 목록 등록')).toContainText('완료')
  await preview(page); await approveButton(page).click(); await confirm(page, '1월 대회 승인')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('응답을 확인하지 못했습니다')
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(step(page, '승인')).toContainText('완료')
  expect(server.commands).toHaveLength(2)
  expect(await page.evaluate(key => sessionStorage.getItem(key), `orne:admin:pending:${adminMemberId}`)).toBeNull()
})

test('a command that never arrived is resent with the same id only after the server says so', async ({ page }) => {
  const server = await serve(page, { version: 1, registered: true })
  server.answer = () => server.commands.length === 1 ? 'dropped' : 'ok'
  await open(page); await preview(page); await approveButton(page).click(); await confirm(page, '1월 대회 승인')
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toContainText('서버에 아직 반영되지 않았습니다')
  expect(server.commands).toHaveLength(1)
  await page.getByRole('button', { name: '같은 요청 다시 보내기' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(step(page, '승인')).toContainText('완료')
  expect(server.commands).toHaveLength(2)
  expect(server.commands[1]).toEqual(server.commands[0])
})

test('a server refusal is explained and needs a new preview', async ({ page }) => {
  const server = await serve(page, { version: 1, registered: true, answer: () => ({ status: 409, code: 'MONTHLY_COMMAND_CONFLICT' }) })
  await open(page); await preview(page); await approveButton(page).click()
  server.version = 2
  await confirm(page, '1월 대회 승인')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('미리보기부터 다시 확인하세요')
  await page.getByRole('button', { name: '닫고 최신 내용 확인' }).click()
  await expect(page.getByLabel('공개 시각 (KST)')).toHaveValue('')
  await expect(approveButton(page)).toBeDisabled()
  expect(server.commands).toHaveLength(1)
})

test('renaming an approved contest shows why the server refused', async ({ page }) => {
  await serve(page, { version: 2, registered: true, plan: { publishAt, approvalCommand: adminMemberId }, answer: () => ({ status: 409, code: 'MONTHLY_ALREADY_APPROVED' }) })
  await page.goto('/admin/competitions')
  await page.getByRole('button', { name: '이름 변경', exact: true }).click()
  await page.getByRole('textbox', { name: '대회 이름' }).fill('새 이름')
  await page.getByRole('button', { name: '변경 내용 확인' }).click()
  await expect(page.getByRole('dialog')).toContainText('승인 전에만 바꿀 수 있습니다')
  await confirm(page, '이름 변경')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('이미 승인된 대회라')
})

test('cancelling a contest names it and warns that the month ends for good', async ({ page }) => {
  const server = await serve(page)
  await page.goto('/admin/competitions')
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText(month.name)
  await expect(page.getByRole('dialog')).toContainText('이 달 대회가 완전히 끝나고 되돌릴 수 없습니다.')
  expect(server.commands).toHaveLength(0)
})
