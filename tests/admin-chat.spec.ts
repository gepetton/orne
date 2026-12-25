import { test, expect, type Page } from '@playwright/test'
import { adminSession } from './admin-fixture'

const admin = 'https://api.orne.test/api/v1/admin'
const text = '<img src=x onerror="window.hacked=1"><b>굵게</b>\nhttps://example.com'
const report = { id: 'c0000000-0000-0000-0000-000000000001', kind: 'message', status: 'open', result: null, judged: false, messageId: 'd0000000-0000-0000-0000-000000000001', messageStatus: 'held', room: 'main', text,
  writtenAt: '2026-12-25T01:00:00Z', memberId: 'm1', authorId: 'e0000000-0000-0000-0000-000000000001', nickname: '신고된회원', memberStatus: 'active', restrictedUntil: null, reports: 4, countedReports: 3, reasons: ['abuse', 'spam'], openedAt: '2026-12-25T02:00:00Z', closedAt: null }

async function overview(page: Page, features: Record<string, boolean>) {
  await page.route(`${admin}/maintenance`, route => route.fulfill({ json: { maintenance: false, version: 1, updatedAt: '2026-12-25T00:00:00Z' } }))
  await page.route(`${admin}/site-features`, route => route.fulfill({ json: { features: { market: true, practice: true, arena: true, account: true, ...features }, version: 7, updatedAt: null } }))
  await page.route(`${admin}/overview`, route => route.fulfill({ json: {} }))
  await page.route(`${admin}/worker-status`, route => route.fulfill({ json: { localSchedulers: { scope: 'process', observedAt: '2026-12-25T00:00:00Z', items: [] }, pendingWork: {}, ingestion: { items: [] }, stream: { current: { state: 'receiving', updatedAt: '2026-12-25T00:00:00Z', expired: false, lastError: null } } } }))
}

test('chat commands carry one command id and no version, a lost answer repeats the same one, and a report is only text', async ({ page }) => {
  await adminSession(page)
  await overview(page, { chat: false, news: false, 'domestic-reference': false })
  const writes: { path: string; body: Record<string, unknown> }[] = []
  const room = { id: 'main', locked: false, slowSeconds: 5 }
  await page.route(`${admin}/chat**`, route => route.fulfill({ json: { rooms: [room], bots: [], terms: ['금지말'], restrictions: [] } }))
  await page.route(`${admin}/chat/cases?**`, route => {
    const query = new URL(route.request().url()).searchParams
    return route.fulfill({ json: query.has('after') ? { items: [], next: null } : { items: [report], next: report.id } })
  })
  await page.route(`${admin}/chat/*/commands`, route => {
    writes.push({ path: new URL(route.request().url()).pathname.split('/admin/')[1] ?? '', body: route.request().postDataJSON() })
    return writes.length === 1 ? route.abort('failed') : route.fulfill({ json: {} })
  })
  const switches: Record<string, unknown>[] = []
  await page.route(`${admin}/site-features/commands`, route => { switches.push(route.request().postDataJSON()); return route.fulfill({ json: {} }) })
  const dialog = page.getByRole('dialog')
  const apply = async (name = '확인하고 적용') => { await dialog.getByLabel('처리 사유').fill('운영 기준'); await dialog.getByRole('button', { name }).click() }

  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: '처리할 채팅 신고 1건 이상' })).toBeVisible()
  await expect(page.getByRole('switch', { name: '국내 종목 시세 통합' })).toHaveText('닫힘')
  await page.getByRole('switch', { name: '채팅', exact: true }).click()
  await expect(dialog.getByRole('note')).toContainText('채팅을 엽니다')
  await apply()
  await expect(dialog).toHaveCount(0)
  expect(switches[0]).toMatchObject({ expectedVersion: 7, data: { chat: true } })
  await page.getByRole('switch', { name: '뉴스', exact: true }).click()
  await expect(dialog.getByRole('note')).toContainText('뉴스를 엽니다')
  await apply()
  await expect(dialog).toHaveCount(0)
  expect(switches[1]).toMatchObject({ expectedVersion: 7, data: { news: true } })

  await page.getByRole('navigation', { name: '관리자 메뉴' }).getByRole('link', { name: '채팅' }).click()
  const row = page.getByRole('table', { name: '처리할 신고 목록' }).getByRole('row').nth(1)
  await expect(row).toContainText('<b>굵게</b>')
  await expect(row.locator('img, b, a')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined()
  // A hidden message is closed only by showing or deleting it.
  await expect(row.getByRole('button', { name: '문제 없음' })).toHaveCount(0)

  await row.getByRole('button', { name: '글 삭제' }).click()
  await expect(dialog.getByRole('note')).toContainText('되돌릴 수 없습니다')
  await apply()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes[0]?.path).toBe('chat/delete-message/commands')
  expect(writes[1]).toEqual(writes[0])
  // The server refuses any other field.
  expect(writes[0]?.body).toEqual({ commandId: expect.stringMatching(/^[0-9a-f-]{36}$/), reason: '운영 기준', data: { messageId: report.messageId } })

  await row.getByRole('button', { name: '채팅 정지' }).click()
  await dialog.getByLabel('정지 기간').selectOption('7')
  await dialog.getByRole('button', { name: '변경 내용 확인' }).click()
  await apply()
  await expect(dialog).toHaveCount(0)
  const restriction = writes[2]?.body.data as { authorId: string; until: string }
  expect(writes[2]?.path).toBe('chat/restrict-author/commands')
  expect(Object.keys(restriction).sort()).toEqual(['authorId', 'until'])
  expect(restriction.authorId).toBe(report.authorId)
  expect(Math.abs(Date.parse(restriction.until) - Date.now() - 7 * 86_400_000)).toBeLessThan(60_000)
  expect(writes[2]?.body.commandId).not.toBe(writes[0]?.body.commandId)

  // Locking keeps the slow mode, which the same command sets.
  await page.getByRole('button', { name: '방 잠그기' }).click()
  await apply()
  await expect(dialog).toHaveCount(0)
  expect(writes[3]).toMatchObject({ path: 'chat/set-room/commands', body: { data: { room: 'main', locked: true, slowSeconds: 5 } } })
})

test('an API without the chat shows no menu, no count and no error', async ({ page }) => {
  await adminSession(page)
  await overview(page, {})
  const probed: string[] = []
  await page.route(`${admin}/chat**`, route => { probed.push('chat'); return route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } }) })
  await page.route(`${admin}/chat/cases?**`, route => { probed.push('cases'); return route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } }) })
  await page.goto('/admin')
  await expect(page.getByRole('switch', { name: '모의매매 공개' })).toHaveText('공개')
  await expect.poll(() => new Set(probed).size).toBe(2)
  await expect(page.getByRole('navigation', { name: '관리자 메뉴' }).getByRole('link', { name: '채팅' })).toHaveCount(0)
  await expect(page.getByText('채팅')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.goto('/admin/chat')
  await expect(page.getByText('이 서버에는 아직 채팅 관리가 없습니다.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
