import { test, expect, type Page } from '@playwright/test'
import { adminSession } from './admin-fixture'

// Area switches from /site-status.json: closed areas lose their menus and explain direct visits,
// while the administrator's sign-in path stays usable. The API refusal itself is tested in orne-api.
const marketOnly = { market: true, practice: false, arena: false, account: false }
async function siteStatus(page: Page, status: Record<string, unknown>) {
  await page.route('**/site-status.json', route => route.fulfill({ json: status }))
}
async function publicApi(page: Page) {
  const memberCalls: string[] = []
  await page.route('https://api.orne.test/**', route => {
    const path = new URL(route.request().url()).pathname
    if (/^\/api\/v1\/(?:me|auth|members|competitions)(?:\/|$)/.test(path)) memberCalls.push(path)
    return route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
  })
  return memberCalls
}

test('only the market shows its menu while practice, Arena and login are closed', async ({ page }) => {
  await siteStatus(page, { maintenance: false, unavailable: false, features: marketOnly })
  const memberCalls = await publicApi(page)
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '서비스 메뉴' })
  await expect(nav.getByRole('link', { name: '마켓' })).toBeVisible()
  await expect(nav.getByRole('link', { name: '모의매매' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: '오르네 Arena' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: '내 정보' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '로그인' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '서비스 소개' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Arena 배너' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /대회 참가하기|Arena 보기/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'SK하이닉스 현재가 보기' })).toBeVisible()
  expect(memberCalls).toEqual([])
})

test('closed addresses explain that the area is coming and never mount its screen', async ({ page }) => {
  await siteStatus(page, { maintenance: false, unavailable: false, features: marketOnly })
  const memberCalls = await publicApi(page)
  const cases: [string, string][] = [
    ['/practice', '모의매매는 준비 중이에요'],
    ['/arena', 'Arena는 준비 중이에요'],
    ['/arena/trade?contest=c1', 'Arena는 준비 중이에요'],
    ['/me/overview', '로그인과 회원 기능은 준비 중이에요'],
    ['/friends', '로그인과 회원 기능은 준비 중이에요'],
    ['/calendar', '로그인과 회원 기능은 준비 중이에요'],
    ['/login', '로그인과 회원 기능은 준비 중이에요'],
    ['/signup', '로그인과 회원 기능은 준비 중이에요'],
  ]
  for (const [path, title] of cases) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByRole('link', { name: '마켓 보기' })).toHaveAttribute('href', '/')
    await expect(page.getByText('로그인 후 이용하세요')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /카카오 로그인|Google로 로그인/ })).toHaveCount(0)
  }
  expect(memberCalls).toEqual([])
})

test('the administrator still reaches the sign-in buttons from /admin while login is closed', async ({ page }) => {
  await siteStatus(page, { maintenance: true, unavailable: false, features: { market: false, practice: false, arena: false, account: false } })
  await publicApi(page)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('button', { name: 'Google로 로그인' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '로그인과 회원 기능은 준비 중이에요' })).toHaveCount(0)
})

test('maintenance still closes the whole site even when the market switch is open', async ({ page }) => {
  await siteStatus(page, { maintenance: true, unavailable: false, features: marketOnly })
  await publicApi(page)
  for (const path of ['/', '/markets/sk-hynix', '/about']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
    await expect(page.locator('header')).toHaveCount(0)
  }
})

test('the introduction drops closed areas and their questions', async ({ page }) => {
  await siteStatus(page, { maintenance: false, unavailable: false, features: marketOnly })
  await publicApi(page)
  await page.goto('/about')
  await expect(page.locator('#l2-market')).toBeVisible()
  await expect(page.locator('#l2-practice')).toHaveCount(0)
  await expect(page.locator('#l2-arena')).toHaveCount(0)
  await expect(page.locator('#l2-faq')).toHaveCount(0)
  await expect(page.getByText('모의매매와 Arena는 준비 중이에요')).toBeVisible()
})

test('a status without areas (older API) keeps every menu as before', async ({ page }) => {
  await siteStatus(page, { maintenance: false, unavailable: false })
  await publicApi(page)
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '서비스 메뉴' })
  await expect(nav.getByRole('link', { name: '모의매매' })).toBeVisible()
  await expect(nav.getByRole('link', { name: '오르네 Arena' })).toBeVisible()
  await expect(page.getByRole('link', { name: '로그인' })).toBeVisible()
  await page.goto('/practice')
  // Guests see practice itself and are asked to log in only to trade.
  await expect(page.getByRole('link', { name: '로그인하고 매수하기' })).toBeVisible()
})

test('admin area switch confirms a risky change with before and after values', async ({ page }) => {
  await adminSession(page)
  await siteStatus(page, { maintenance: true, unavailable: false, features: { market: false, practice: false, arena: false, account: false } })
  let areas = { features: marketOnly, version: 3, updatedAt: '2026-12-12T01:00:00Z' }
  const writes: Record<string, unknown>[] = []
  await page.route(url => url.pathname === '/api/v1/admin/maintenance', route => route.fulfill({ json: { maintenance: true, version: 2, updatedAt: '2026-11-13T01:00:00Z' } }))
  await page.route('https://api.orne.test/api/v1/admin/site-features**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: areas })
    const body = route.request().postDataJSON(); writes.push(body)
    areas = { ...areas, features: { ...areas.features, practice: true }, version: 4 }
    return route.fulfill({ json: { id: 'site-features', after: areas } })
  })
  await page.goto('/admin')
  const practice = page.getByRole('switch', { name: '모의매매 공개' })
  await expect(practice).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('switch', { name: '마켓 공개' })).toHaveAttribute('aria-checked', 'true')
  await practice.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('note')).toContainText('위험 작업')
  await expect(dialog.getByRole('note')).toContainText('모의매매를 공개합니다')
  await expect(dialog.locator('del')).toHaveText('아니요')
  await expect(dialog.getByText('오르네 웹사이트 영역')).toBeVisible()
  expect(writes).toHaveLength(0)
  await page.getByLabel('처리 사유').fill('모의매매 공개 준비')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(practice).toHaveAttribute('aria-checked', 'true')
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ expectedVersion: 3, data: { practice: true }, reason: '모의매매 공개 준비' })
})

test('a single open area drops the mobile tab bar and the space kept for it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await publicApi(page)
  const measure = () => page.evaluate(() => {
    const footer = document.querySelector('.site-footer')?.getBoundingClientRect()
    const root = document.getElementById('root')
    return {
      rootPadding: root ? getComputedStyle(root).paddingBottom : null,
      tabsHeight: getComputedStyle(document.body).getPropertyValue('--mobile-tabs-height').trim(),
      // Subpixel layout can leave a fraction of a pixel either way; anything larger is real space.
      gapBelowFooter: footer ? Math.abs(Math.round(document.documentElement.scrollHeight - (footer.bottom + window.scrollY))) : null,
    }
  })
  await siteStatus(page, { maintenance: false, unavailable: false, features: marketOnly })
  for (const path of ['/', '/practice', '/about']) {
    await page.goto(path)
    await expect(page.locator('.site-footer').first()).toBeVisible()
    await expect(page.locator('.app-primary-nav')).toBeHidden()
  }
  await page.goto('/')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  expect(await measure()).toEqual({ rootPadding: '0px', tabsHeight: '0px', gapBelowFooter: 0 })

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await publicApi(page)
  await siteStatus(page, { maintenance: false, unavailable: false, features: { ...marketOnly, arena: true } })
  await page.goto('/')
  const nav = page.locator('.app-primary-nav')
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link')).toHaveText(['마켓', 'Arena'])
  const box = await nav.boundingBox()
  expect(box && Math.round(box.y + box.height)).toBe(844)
  expect((await measure()).rootPadding).toBe('56px')
})

test('admin kill switches pause orders or execution and are disabled against an older API', async ({ page }) => {
  await adminSession(page)
  await siteStatus(page, { maintenance: true, unavailable: false, features: marketOnly })
  let areas: { features: Record<string, boolean>; version: number; updatedAt: string } = { features: { ...marketOnly, 'practice-orders': true, 'arena-orders': true, execution: true }, version: 5, updatedAt: '2026-12-22T01:00:00Z' }
  const writes: Record<string, unknown>[] = []
  await page.route(url => url.pathname === '/api/v1/admin/maintenance', route => route.fulfill({ json: { maintenance: true, version: 2, updatedAt: '2026-11-13T01:00:00Z' } }))
  await page.route('https://api.orne.test/api/v1/admin/site-features**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: areas })
    const body = route.request().postDataJSON(); writes.push(body)
    areas = { ...areas, features: { ...areas.features, ...body.data }, version: areas.version + 1 }
    return route.fulfill({ json: { id: 'site-features', after: areas } })
  })
  await page.goto('/admin')
  const execution = page.getByRole('switch', { name: '서버 체결' })
  await expect(execution).toHaveAttribute('aria-checked', 'true')
  await expect(execution).toHaveText('진행')
  await expect(page.getByRole('switch', { name: '모의매매 신규 주문' })).toHaveText('접수')
  await execution.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('note')).toContainText('서버 체결을 멈춥니다')
  expect(writes).toHaveLength(0)
  await page.getByLabel('처리 사유').fill('호가 이상 확인 중')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(execution).toHaveText('정지')
  expect(writes[0]).toMatchObject({ expectedVersion: 5, data: { execution: false }, reason: '호가 이상 확인 중' })

  // The later switches stay hidden until the API sends them.
  const reference = page.getByRole('switch', { name: '국내 종목 시세 통합' })
  const reserved = page.getByRole('switch', { name: '신규 예약 주문' }), exits = page.getByRole('switch', { name: '신규 손절·익절 설정' })
  await expect(reserved).toHaveCount(0)
  await expect(exits).toHaveCount(0)
  await expect(reference).toHaveCount(0)
  areas = { ...areas, features: { ...areas.features, 'reserved-orders': false, 'exit-orders': true, 'domestic-reference': false } }
  await page.reload()
  await expect(exits).toHaveText('접수')
  await expect(reserved).toHaveText('닫힘')
  await reserved.click()
  await expect(dialog.getByRole('heading')).toHaveText('신규 예약 주문 열기')
  for (const text of ['모의매매와 Arena에서 같은 때', '2월 대회부터']) await expect(dialog.getByRole('note')).toContainText(text)
  expect(writes).toHaveLength(1)
  await page.getByLabel('처리 사유').fill('예약 주문 공개')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(reserved).toHaveText('열림')
  expect(writes[1]).toMatchObject({ expectedVersion: 6, data: { 'reserved-orders': true } })
  await exits.click()
  await expect(dialog.getByRole('note')).toContainText('이미 걸린 조건은 그대로 팔리고')
  await dialog.getByRole('button', { name: '취소', exact: true }).click()
  await expect(reference).toHaveText('닫힘')
  await reference.click()
  await expect(dialog.getByRole('heading')).toHaveText('국내 종목 시세 통합 열기')
  await dialog.getByRole('button', { name: '취소', exact: true }).click()

  areas = { features: marketOnly, version: 3, updatedAt: '2026-12-12T01:00:00Z' }
  await page.reload()
  await expect(page.getByRole('switch', { name: '서버 체결' })).toBeDisabled()
  await expect(page.getByRole('switch', { name: '서버 체결' })).toHaveText('미지원')
})

test('the Arena is closed or asks for login at its new addresses, also when an earlier one is opened', async ({ page }) => {
  await publicApi(page)
  await siteStatus(page, { maintenance: false, unavailable: false, features: marketOnly })
  for (const [from, to] of [['/competitions?view=rules', '/arena?view=rules'], ['/competitions/trade?contest=c1#positions', '/arena/trade?contest=c1#positions'], ['/arena/trade/', '/arena/trade/']] as const) {
    await page.goto(from)
    await expect(page.getByRole('heading', { name: 'Arena는 준비 중이에요' })).toBeVisible()
    await expect(page).toHaveURL(to)
  }
  await siteStatus(page, { maintenance: false, unavailable: false, features: { ...marketOnly, arena: true, account: true } })
  for (const from of ['/arena/trade?contest=c1#positions', '/competitions/trade?contest=c1#positions']) {
    await page.goto(from)
    await expect(page.getByRole('heading', { name: '로그인 후 이용하세요' })).toBeVisible()
    await expect(page).toHaveURL('/arena/trade?contest=c1#positions')
  }
  // A return saved before the addresses changed, and the ones that must still be refused.
  expect(await page.evaluate(async values => {
    const { safeLoginReturn } = await import('/src/lib/auth/session.ts' as string) as { safeLoginReturn: (value: string) => string }
    return values.map(safeLoginReturn)
  }, ['/competitions/trade?contest=c1#x', '/competitions', '/arena?view=rules', '/arena/other', '//evil.example', '/arena\\evil.example'])).toEqual(['/arena/trade?contest=c1#x', '/arena', '/arena?view=rules', '/', '/', '/'])
})
