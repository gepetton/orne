import { readFileSync } from 'node:fs'
import { memberFixtures } from './member-fixture'
import { arenaFixture, contestId } from './arena-fixture'
import { test, expect, type Page } from '@playwright/test'
const signupPolicy = JSON.parse(readFileSync('src/data/signup-policy.json', 'utf8'))
const memberDataPolicy = JSON.parse(readFileSync('src/data/signup-policy-member-data-v4.json', 'utf8'))
const publicPolicy = JSON.parse(readFileSync('src/data/signup-policy-public-v6.json', 'utf8'))
/** The server names the document it registers members with; without a name it is the trial one. */
const serverDocuments = (page: Page, documentVersion?: string) => page.route(`${API}/providers`, route => route.fulfill({ json: { enabled: true, providers: ['google', 'kakao'], documentVersion } }))
const API = 'https://api.orne.test/api/v1/auth'
const AUTH = 'https://auth.orne.test/auth/v1'
const member = { id: 'a0000000-0000-0000-0000-000000000001', createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T01:00:00Z' }
function session(provider = 'google') {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = `${Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: member.id, exp, aud: 'authenticated' })).toString('base64url')}.test`
  return { access_token: token, refresh_token: 'test-refresh-only', expires_in: 3600, expires_at: exp, token_type: 'bearer', user: { id: member.id, aud: 'authenticated', app_metadata: { provider }, user_metadata: {}, created_at: member.createdAt } }
}
async function fixtures(page: Page, provider = 'google') {
  const members = await memberFixtures(page)
  await arenaFixture(page, { friendsFallback: true })
  await page.route(`${API}/**`, route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({ status: name === 'logout' ? 204 : 200, json: name === 'logout' ? undefined : { member, provider } })
  })
  await page.route(`${AUTH}/token**`, route => route.fulfill({ json: session(provider) }))
  await page.route(`${AUTH}/logout**`, route => route.fulfill({ status: 204 }))
  await page.route(`${AUTH}/authorize**`, route => route.fulfill({ contentType: 'text/html', body: 'OAuth provider fixture' }))
  return members
}
async function oauth(page: Page, provider = 'google') {
  await page.goto('/login')
  if (process.env.VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED === 'true') await page.getByRole('checkbox', { name: '만 14세 이상입니다' }).check()
  await page.getByRole('button', { name: provider === 'google' ? 'Google로 로그인' : '카카오 로그인', exact: true }).click()
  await page.waitForURL(`${AUTH}/authorize**`)
}
test('existing member callback refreshes session once, restores it, and logs out', { tag: '@smoke' }, async ({ page }) => {
  await fixtures(page)
  let registrations = 0, logouts = 0
  page.on('request', req => { if (req.url() === `${API}/session`) registrations++; if (req.url() === `${API}/logout`) logouts++ })
  await oauth(page)
  const redirect = new URL(page.url())
  expect(redirect.searchParams.get('code_challenge_method')).toBe('s256')
  expect(redirect.searchParams.get('code_challenge')).toBeTruthy()
  expect(redirect.searchParams.get('redirect_to')).toBe('http://127.0.0.1:5184/auth/callback')
  await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  expect(registrations).toBe(1)
  await page.goto('/me/account')
  await expect(page.getByRole('heading', { name: 'Google', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Google', exact: true })).toBeVisible()
  expect(registrations).toBe(1)
  await page.getByRole('button', { name: '프로필 메뉴', exact: true }).click()
  await page.locator('.header-profile-dropdown').getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.getByRole('link', { name: '로그인', exact: true }).first()).toBeVisible()
  expect(logouts).toBe(1)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
})
test('legacy brand session migrates before login and cannot return after logout', async ({ page }) => {
  await fixtures(page)
  await page.goto('/login')
  await page.evaluate(data => {
    localStorage.setItem('oreunae:auth:v1', JSON.stringify(data))
    localStorage.setItem('oreunae:theme', 'dark')
    localStorage.setItem('orne:theme', 'light')
    localStorage.setItem('oreunae:saved', '["demo-smsn-usdc"]')
    localStorage.removeItem('orne:saved')
    sessionStorage.setItem('oreunae:auth:return', '/me/account')
  }, session())
  await page.goto('/me/account')
  await expect(page.getByRole('heading', { name: 'Google', exact: true })).toBeVisible()
  expect(await page.evaluate(() => ({
    old: localStorage.getItem('oreunae:auth:v1'),
    current: !!localStorage.getItem('orne:auth:v1'),
    theme: localStorage.getItem('orne:theme'),
    saved: localStorage.getItem('orne:saved'),
    returnTo: sessionStorage.getItem('orne:auth:return'),
  }))).toEqual({ old: null, current: true, theme: 'light', saved: '["demo-smsn-usdc"]', returnTo: '/me/account' })
  await page.getByRole('button', { name: '프로필 메뉴', exact: true }).click()
  await page.locator('.header-profile-dropdown').getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
  await page.reload()
  await expect(page.getByRole('link', { name: '로그인', exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
})

test('OAuth started before the rename restores its legacy PKCE verifier', async ({ page }) => {
  await fixtures(page)
  await oauth(page)
  await page.goto('/login')
  const verifier = await page.evaluate(() => {
    const value = localStorage.getItem('orne:auth:v1-code-verifier')
    if (!value) throw new Error('PKCE verifier missing')
    localStorage.setItem('oreunae:auth:v1-code-verifier', value)
    localStorage.removeItem('orne:auth:v1-code-verifier')
    return JSON.parse(value) as string
  })
  let received: string | undefined
  await page.route(`${AUTH}/token**`, route => {
    received = route.request().postDataJSON().code_verifier
    return route.fulfill({ json: session() })
  })
  await page.goto('/auth/callback?code=legacy-pkce-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  expect(received).toBe(verifier)
  expect(await page.evaluate(() => localStorage.getItem('oreunae:auth:v1-code-verifier'))).toBeNull()
})

test('Kakao requests profile scopes without email', async ({ page }) => {
  await fixtures(page, 'kakao'); await oauth(page, 'kakao')
  const url = new URL(page.url())
  expect(url.searchParams.get('provider')).toBe('kakao')
  expect(url.searchParams.get('scope')).toBe('profile_nickname profile_image')
  expect(url.searchParams.has('scopes')).toBe(false)
})
test('login uses fixed providers without availability or document requests', async ({ page }) => {
  await fixtures(page)
  const reads: string[] = []
  page.on('request', request => { if (/auth\/(providers|signup-documents)$/.test(request.url())) reads.push(request.url()) })
  await page.addInitScript(() => sessionStorage.setItem('orne:demo-signed-in', 'true'))
  await oauth(page)
  expect(reads).toEqual([])
  expect(new URL(page.url()).searchParams.get('provider')).toBe('google')
})
test('callback cancellation removes provider error from URL and does not sign in', async ({ page }) => {
  await fixtures(page)
  await page.goto('/auth/callback?error=access_denied&error_description=private-provider-detail')
  await expect(page.getByRole('alert')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
  await expect(page.getByText('private-provider-detail')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Google로 로그인' })).toBeVisible()
})
test('revoked backend session clears stored login', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.route(`${API}/me`, route => route.fulfill({ status: 401, json: { code: 'AUTH_SESSION_REVOKED' } }))
  await page.goto('/login')
  await expect(page.getByRole('alert')).toContainText('만료')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
})
test('login failure can retry through the provider button without a session retry control', async ({ page }) => {
  await fixtures(page); let attempts = 0
  await page.route(`${API}/session`, route => route.fulfill(++attempts === 1 ? { status: 503, json: { code: 'DATABASE_UNAVAILABLE' } } : { json: { member, provider: 'google' } }))
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: '로그인 상태 다시 확인' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Google로 로그인', exact: true }).click()
  await page.waitForURL(`${AUTH}/authorize**`)
  await page.goto('/auth/callback?code=retry-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  expect(attempts).toBe(2)
})
test('logout API failure clears local session and reports incomplete server logout', async ({ page }) => {
  await fixtures(page); await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  await page.route(`${API}/logout`, route => route.fulfill({ status: 503, json: { code: 'DATABASE_UNAVAILABLE' } }))
  await page.getByRole('button', { name: '프로필 메뉴', exact: true }).click()
  await page.locator('.header-profile-dropdown').getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('서버 세션 종료를 확인하지 못했어요')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
})
test('mobile account tab restores the member overview after login and links to friends, activity and settings', async ({ page }) => {
  const backend = await fixtures(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = page.getByRole('navigation', { name: '서비스 메뉴' })
  await expect(menu.getByRole('link')).toHaveCount(4)
  const account = menu.getByRole('link', { name: /내 정보/ })
  await account.click()
  await expect(page).toHaveURL(/\/me\/overview$/)
  await expect(account).toHaveAttribute('aria-current', 'page')
  await expect(account).toHaveAccessibleName('내 정보')
  await page.getByRole('main').getByRole('link', { name: '로그인', exact: true }).click()
  await page.getByRole('button', { name: 'Google로 로그인' }).click()
  await page.waitForURL(`${AUTH}/authorize**`)
  backend.setRelationship('incoming')
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(/\/me\/overview$/)
  await expect(page.getByRole('heading', { name: '내 정보', exact: true })).toBeVisible()
  await expect(account).toHaveAttribute('aria-current', 'page')
  await expect(account).toHaveAccessibleName(/받은 친구 요청 1개/)
  const destinations = page.getByRole('navigation', { name: '내 정보 메뉴' })
  await expect(destinations.getByRole('link', { name: /친구/ })).toHaveAccessibleName(/받은 친구 요청 1개/)
  await destinations.getByRole('link', { name: /친구/ }).click()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(account).toHaveAttribute('aria-current', 'page')
  await account.click()
  await destinations.getByRole('link', { name: '내 활동', exact: true }).click()
  await expect(page).toHaveURL(/\/me$/)
  await account.click()
  await destinations.getByRole('link', { name: '계정 관리', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Google', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(menu.getByRole('link')).toHaveCount(3)
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
})
test('a tampered external return URL cannot leave the application', async ({ page }) => {
  await fixtures(page); await oauth(page)
  await page.goto('/auth/callback?error=access_denied')
  await page.evaluate(() => sessionStorage.setItem('orne:auth:return', '//evil.example'))
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL('http://127.0.0.1:5184/')
})


test('new Google member explicitly consents, registers and returns to trading', async ({ page }) => {
  await fixtures(page)
  const ageRequired = process.env.VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED === 'true'
  let logins = 0, writes = 0, registered = false
  let finishSignup!: () => void
  const pendingSignup = new Promise<void>(resolve => { finishSignup = resolve })
  page.on('request', req => { if (req.url() === `${API}/session`) logins++ })
  await page.route(`${API}/me`, route => route.fulfill(registered ? { json: { member, provider: 'google' } } : { status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } }))
  await page.route(`${API}/signup`, async route => {
    expect(route.request().postDataJSON()).toEqual({ documentVersion: signupPolicy.version, termsAccepted: true, collectionAccepted: true, ...(ageRequired ? { ageConfirmed: true } : {}) })
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    await pendingSignup
    registered = true; writes++
    await route.fulfill({ json: { member, provider: 'google' } })
  })
  await page.goto(`/arena?contest=${contestId}`)
  // The Arena main page opens to guests; joining is what asks for login.
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
  await page.getByRole('link', { name: '참가하기', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  if (ageRequired) {
    await expect(page.getByRole('button', { name: 'Google로 로그인', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: '카카오 로그인', exact: true })).toBeDisabled()
    await page.getByRole('checkbox', { name: '만 14세 이상입니다' }).check()
  }
  await page.getByRole('button', { name: 'Google로 로그인', exact: true }).click()
  await page.waitForURL(`${AUTH}/authorize**`)
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(/\/signup$/)
  await expect(page.getByRole('heading', { name: '시작하기 전에 확인해 주세요' })).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('orne:auth:return'))).toBe(`/arena?contest=${contestId}`)
  expect(writes).toBe(0)
  await page.reload()
  await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toBeDisabled()
  await expect(page.getByRole('link', { name: '이용약관 읽기', exact: true })).toHaveAttribute('href', `/terms?version=${signupPolicy.version}`)
  await page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' }).check()
  if (ageRequired) {
    await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toBeDisabled()
    await page.getByRole('checkbox', { name: '만 14세 이상입니다' }).check()
  }
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(page.getByRole('button', { name: '가입하는 중…', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '가입하지 않고 나가기', exact: true })).toBeDisabled()
  await expect(page.getByText('종료하는 중…', { exact: true })).toHaveCount(0)
  finishSignup()
  await expect(page).toHaveURL(new RegExp(`/arena\\?contest=${contestId}$`))
  expect(writes).toBe(1); expect(logins).toBe(0)
  await page.reload()
  await page.getByRole('button', { name: '참가하기', exact: true }).click()
  await expect(page.getByRole('button', { name: '공개에 동의하고 참가하기', exact: true })).toBeEnabled()
  expect(writes).toBe(1)
})

test('signup retries API failure and blocks stale policy until page refresh', async ({ page }) => {
  await fixtures(page)
  let tries = 0
  await page.route(`${API}/me`, route => route.fulfill({ status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } }))
  await page.route(`${API}/signup`, async route => {
    tries++
    return route.fulfill(tries === 1 ? { status: 503, json: { code: 'DATABASE_UNAVAILABLE' } } : { status: 409, json: { code: 'SIGNUP_DOCUMENTS_CHANGED' } })
  })
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  const all = page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' })
  await all.check()
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(all).not.toBeChecked()
  await expect(all).toBeDisabled()
  await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '새로고침', exact: true })).toBeVisible()
  expect(tries).toBe(2)
})

test('server disabled signup is reported on submission and cancellation clears auth', async ({ page }) => {
  await fixtures(page)
  const reads: string[] = []
  page.on('request', request => { if (request.url().endsWith('/signup-documents')) reads.push(request.url()) })
  await page.route(`${API}/me`, route => route.fulfill({ status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } }))
  await page.route(`${API}/signup`, route => route.fulfill({ status: 503, json: { code: 'SIGNUP_NOT_AVAILABLE' } }))
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' }).check()
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(page.getByRole('alert')).toHaveText('현재 신규 가입을 받고 있지 않아요.')
  expect(reads).toEqual([])
  let finishLogout!: () => void
  const pendingLogout = new Promise<void>(resolve => { finishLogout = resolve })
  await page.route(`${AUTH}/logout**`, async route => { await pendingLogout; await route.fulfill({ status: 204 }) })
  const cancel = page.getByRole('button', { name: '가입하지 않고 나가기', exact: true })
  await cancel.click()
  await expect(cancel).toHaveAttribute('aria-busy', 'true')
  await expect(cancel).toBeDisabled()
  await expect(page.getByRole('button', { name: '동의하고 가입하기', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '동의하고 가입하기', exact: true })).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByText('가입하는 중…', { exact: true })).toHaveCount(0)
  finishLogout()
  await expect(page).toHaveURL('/')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
})

test('auth check retains the header and page shell instead of a full-screen message', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route(`${API}/me`, async route => { await gate; await route.fulfill({ json: { member, provider: 'google' } }) })
  await page.goto('/me')
  await expect(page.getByRole('navigation', { name: '서비스 메뉴', exact: true })).toBeVisible()
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByText('로그인 상태를 확인하고 있어요.')).toHaveCount(0)
  release()
  await expect(page.getByRole('heading', { name: '내 활동', exact: true })).toBeVisible()
})

test('agreement links open policy pages and preview never authenticates', async ({ page }) => {
  await fixtures(page)
  await page.goto('/signup?preview=1')
  const all = page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' })
  const terms = page.getByRole('checkbox', { name: '필수 이용약관 동의' })
  const collection = page.getByRole('checkbox', { name: '필수 개인정보 수집·이용 동의' })
  const submit = page.getByRole('button', { name: '동의하고 가입하기' })
  await expect(all).not.toBeChecked()
  await expect(submit).toBeDisabled()
  await terms.check()
  await expect(all).toBeChecked({ indeterminate: true })
  const read = page.getByRole('link', { name: '개인정보 수집·이용 안내 읽기' })
  await expect(read).toHaveAttribute('href', `/privacy-collection?version=${signupPolicy.version}`)
  const popupPromise = page.waitForEvent('popup')
  await read.click()
  const popup = await popupPromise
  await expect(popup.getByRole('heading', { name: '개인정보 수집·이용 안내', exact: true })).toBeVisible()
  await popup.close()
  await expect(collection).not.toBeChecked()
  await expect(terms).toBeChecked()
  await all.check()
  await expect(submit).toBeEnabled()
  await collection.uncheck()
  await expect(submit).toBeDisabled()
  await collection.check()
  await submit.click()
  await expect(page.getByRole('status')).toContainText('가입을 완료하지 못했어요')
  await page.reload()
  await expect(all).not.toBeChecked()
})

test('an unrelated 404 is an error and cannot be mistaken for a new member', async ({ page }) => {
  await fixtures(page)
  await page.route(`${API}/me`, route => route.fulfill({ status: 404, json: { code: 'ROUTE_NOT_FOUND' } }))
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).not.toHaveURL(/\/signup$/)
})


test('my page opens actual leaderboard and account as separate destinations', async ({ page }) => {
  await fixtures(page); await arenaFixture(page, { joined: true, friendsFallback: true })
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/me')
  await page.locator('.my-contest-row').getByRole('link', { name: '리더보드', exact: true }).click()
  await expect(page).toHaveURL(/view=leaderboard/)
  await page.goto('/me')
  await page.getByRole('link', { name: '내 계좌', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/arena/trade\\?contest=${contestId}$`))
  await expect(page.getByRole('form', { name: '대회 주문' })).toBeVisible()
})

test('my page shows live friends and never invents past competition results', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/me')
  await expect(page.locator('.my-friends-panel')).toContainText('표시할 친구 순위가 없어요.')
  await expect(page.getByRole('heading', { name: '참가한 대회가 없어요' })).toBeVisible()
  await expect(page.getByText('9월 월간 대회', { exact: true })).toHaveCount(0)
})

test('header profile disclosure closes accessibly and shows the fixed account nickname', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.addInitScript(() => sessionStorage.setItem('orne:arena-preview', JSON.stringify({ name: '목업사용자', joined: ['october-monthly'], avatar: 'data:image/png;base64,legacy' })))
  await page.goto('/me')
  const trigger = page.getByRole('button', { name: '프로필 메뉴', exact: true })
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(trigger.locator('img')).toHaveCount(0)
  await expect(trigger).toContainText('서')
  await trigger.click()
  await expect(page.getByRole('navigation', { name: '계정 메뉴' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await page.getByRole('heading', { name: '내 활동', exact: true }).click()
  await expect(page.getByRole('navigation', { name: '계정 메뉴' })).toHaveCount(0)
  await expect(page.locator('.my-page').getByRole('button', { name: '닉네임 변경' })).toHaveCount(0)
  await expect(page.locator('.my-page').getByRole('link', { name: '계정 관리' })).toHaveCount(0)
  await trigger.click()
  await page.getByRole('navigation', { name: '계정 메뉴' }).getByRole('link', { name: '계정 관리' }).click()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await expect(page.locator('#account-profile')).toContainText('서현')
  await expect(page.locator('#account-profile input')).toHaveCount(0)
  await expect(trigger).toContainText('서')
  await trigger.click()
  await expect(page.locator('.header-profile-identity')).toContainText('서현')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('navigation', { name: '계정 메뉴' }).getByRole('link', { name: '내 활동' })).toBeFocused()
  await page.getByRole('navigation', { name: '계정 메뉴' }).getByRole('link', { name: '계정 관리' }).click()
  await expect(page).toHaveURL(/\/me\/account$/)
  await expect(page.getByRole('heading', { name: '계정 관리', exact: true })).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await expect(page.locator('#account-profile')).toContainText('서현')
  expect(await page.evaluate(() => {
    const saved = sessionStorage.getItem('orne:arena-preview')
    if (!saved) throw new Error('Missing saved fixture state')
    return JSON.parse(saved).name
  })).toBe('목업사용자')
  await expect(page.locator('.account-page')).not.toContainText('목업사용자')
  await expect(page.getByRole('navigation', { name: '계정 메뉴' })).toHaveCount(0)
})


test('friends requests use server IDs, persist on reload and refresh the header', async ({ page }) => {
  const backend = await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/friends?view=find')
  await page.getByLabel('닉네임 검색').fill('느')
  await page.getByRole('button', { name: '검색', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('두 글자')
  await page.getByLabel('닉네임 검색').fill('느린복리')
  await page.getByRole('button', { name: '검색', exact: true }).click()
  const row = page.locator('.friends-person').filter({ hasText: '느린복리' })
  await row.getByRole('button', { name: '친구 요청', exact: true }).click()
  await expect(row).toContainText('수락 대기')
  await page.goto('/friends?view=requests')
  await page.getByRole('button', { name: '보낸 요청 1', exact: true }).click()
  await row.getByRole('button', { name: '요청 취소' }).click()
  await expect(row).toHaveCount(0)
  backend.setRelationship('incoming'); await page.reload()
  await expect(page.getByRole('button', { name: '받은 요청 1', exact: true })).toBeVisible()
  await row.getByRole('button', { name: '수락', exact: true }).click()
  await page.goto('/friends')
  await expect(page.getByRole('heading', { name: '내 친구 1명' })).toBeVisible()
  await page.reload(); await expect(row).toContainText('느린복리')
  await page.getByRole('button', { name: '프로필 메뉴' }).click()
  await expect(page.getByRole('navigation', { name: '계정 메뉴' }).getByLabel(/받은 요청/)).toHaveCount(0)
})

for (const width of [390, 1440]) {
  test(`friend directory copies nickname and prioritizes an exact match at ${width}px`, async ({ page, context }) => {
    await fixtures(page)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize({ width, height: 860 })
    const codeReads: string[] = []
    page.on('request', req => { if (req.url().includes('/me/friends-code')) codeReads.push(req.url()) })
    await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
    await page.route('**/members/search?**', route => route.fulfill({ json: { items: [
      { memberId: '1', nickname: '느긋한수달', relationship: 'none' },
      { memberId: '2', nickname: '수달', relationship: 'incoming' },
    ], nextCursor: null } }))
    await page.goto('/friends?view=find&q=' + encodeURIComponent('수달'))
    await page.getByRole('button', { name: '내 닉네임 복사' }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('서현')
    const people = page.locator('.friends-person')
    await expect(people.first()).toContainText('수달')
    await expect(people.first().locator('strong')).toHaveText('수달')
    await expect(people.nth(1)).toContainText('느긋한수달')
    const overflows = await page.locator('.friends-page').evaluate(el => el.scrollWidth > el.clientWidth)
    expect(overflows).toBe(false)
    expect(codeReads).toEqual([])
    for (const [theme, surface, ink] of [
      ['light', 'rgb(244, 246, 248)', 'rgb(27, 37, 45)'],
      ['dark', 'rgb(28, 32, 37)', 'rgb(242, 244, 245)'],
    ] as const) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value }, theme)
      await expect(page.locator('.friends-identity')).toHaveCSS('background-color', surface)
      await expect(page.locator('.friends-search-field')).toHaveCSS('background-color', surface)
      await expect(page.getByRole('button', { name: '검색', exact: true })).toHaveCSS('background-color', ink)
      await page.screenshot({ path: `/tmp/orne-friends-directory-${width}-${theme}.png`, fullPage: true })
    }
  })
}

test('failed writes retain friends, block confirmation and unblock never restore them', async ({ page }) => {
  const backend = await fixtures(page); backend.setRelationship('friend')
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/friends')
  const row = page.locator('.friends-person').filter({ hasText: '느린복리' })
  await row.getByRole('button', { name: '느린복리 관리' }).click()
  await row.getByRole('button', { name: '친구 삭제', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '취소', exact: true }).click()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '느린복리 관리' }).click()
  await row.getByRole('button', { name: '차단', exact: true }).click()
  backend.failWrites(true)
  await page.getByRole('dialog').getByRole('button', { name: '확인', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('저장하지 못했어요')
  await expect(row).toBeVisible()
  backend.failWrites(false)
  await page.getByRole('dialog').getByRole('button', { name: '확인', exact: true }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('link', { name: '차단 관리', exact: true }).click()
  await row.getByRole('button', { name: '차단 해제' }).click()
  await expect(row).toHaveCount(0)
  await page.goto('/friends'); await expect(page.getByRole('heading', { name: '내 친구 0명' })).toBeVisible()
})

test('friends login restores search, server cursor and summary failure stay explicit', async ({ page }) => {
  const backend = await fixtures(page)
  await page.goto('/friends?view=find&q=' + encodeURIComponent('느린'))
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('button', { name: 'Google로 로그인', exact: true }).click()
  await page.waitForURL(`${AUTH}/authorize**`); await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(url => url.pathname === '/friends' && url.searchParams.get('q') === '느린')
  const next = page.waitForRequest(req => req.url().includes('/members/search?') && new URL(req.url()).searchParams.has('after'))
  await page.getByRole('navigation', { name: '친구 목록 페이지' }).getByRole('button', { name: '다음', exact: true }).click()
  expect(new URL((await next).url()).searchParams.get('after')).toBe('b0000000-0000-0000-0000-000000000001')
  await expect(page.getByText('2페이지', { exact: true })).toBeVisible()
  backend.failSummary(true); await page.reload()
  await expect(page.getByRole('alert')).toContainText('불러오거나 저장하지 못했어요')
})

test('fixed nickname survives reload without a profile write', async ({ page }) => {
  await fixtures(page)
  const writes: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/me/profile') && ['PATCH', 'PUT', 'POST'].includes(request.method())) writes.push(request.method())
  })
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/me/account')
  const profile = page.locator('#account-profile')
  await expect(profile).toContainText('서현')
  await page.reload()
  await expect(profile).toContainText('서현')
  await expect(profile.getByRole('textbox')).toHaveCount(0)
  expect(writes).toEqual([])
})

test('friends leaderboard keeps global rank, uses real competition and handles unevaluated rows', async ({ page }) => {
  const backend = await fixtures(page); backend.setRelationship('friend')
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/me')
  await expect(page.locator('.my-friends-panel')).toContainText('42위')
  await page.locator('.my-friends-panel').getByRole('link', { name: '친구 순위 보기' }).click()
  await expect(page.getByRole('heading', { name: '11월 월간 모의매매대회', exact: true })).toBeVisible()
  await expect(page.locator('.leaderboard tbody tr')).toContainText('42느린복리+12.34%')
  await expect(page.getByRole('columnheader', { name: '평가금액' })).toBeVisible()
  await expect(page.locator('.leaderboard tbody tr td').nth(3)).toHaveText('—')
  await page.getByRole('navigation', { name: '친구 순위 페이지' }).getByRole('button', { name: '다음', exact: true }).click()
  await expect(page.locator('.leaderboard tbody tr')).toContainText('평가 대기느린복리—')
  await expect(page.getByText(/대회 평가 대상/)).toHaveCount(0)
  await page.getByRole('link', { name: '친구 찾기', exact: true }).click()
  await expect(page).toHaveURL(/\/friends\?view=find$/)
  await expect(page.getByLabel('닉네임 검색')).toBeVisible()
})

test('Arena participation returns from login to explicit nickname consent without auto-enrollment', async ({ page }) => {
  await fixtures(page)
  await page.goto(`/arena?contest=${contestId}`)
  // The Arena main page opens to guests; joining is what asks for login.
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
  await page.getByRole('link', { name: '참가하기', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('button', { name: 'Google로 로그인', exact: true }).click()
  await page.waitForURL(`${AUTH}/authorize**`)
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(new RegExp(`/arena\\?contest=${contestId}$`))
  await page.getByRole('button', { name: '참가하기', exact: true }).click()
  await expect(page.getByRole('button', { name: '공개에 동의하고 참가하기' })).toBeEnabled()
  await page.getByRole('button', { name: '공개에 동의하고 참가하기' }).click()
  await page.getByRole('link', { name: '거래하기', exact: true }).click()
  await expect(page.getByRole('form', { name: '대회 주문' })).toBeVisible()
})

test('Arena tabs retain the selected competition and show frozen rules', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto('/arena?view=leaderboard')
  const tabs = page.getByRole('navigation', { name: '대회 내용' })
  await tabs.getByRole('link', { name: '대회 규칙' }).click()
  await expect(page.getByRole('heading', { name: '참가', exact: true })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`contest=${contestId}&view=rules`))
  await tabs.getByRole('link', { name: '리더보드' }).click()
  await expect(page.locator('.leaderboard')).toBeVisible()
  await page.getByRole('button', { name: '친구', exact: true }).click()
  await expect(page.getByRole('button', { name: '친구', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(new RegExp(`contest=${contestId}&view=leaderboard&filter=friends$`))
  await expect(page.getByRole('link', { name: '친구 찾기', exact: true })).toHaveAttribute('href', '/friends?view=find')
})

test('Arena legacy portfolio link preserves the competition and requires explicit admission', async ({ page }) => {
  await fixtures(page)
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  await page.goto(`/arena?contest=${contestId}&view=portfolio`)
  await expect(page).toHaveURL(new RegExp(`/arena/trade\\?contest=${contestId}$`))
  await expect(page.getByRole('heading', { name: '이 대회에 아직 참가하지 않았어요.' })).toBeVisible()
  await expect(page.getByRole('switch', { name: '보유 종목·포지션 공개' })).toHaveCount(0)
})


for (const provider of ['google', 'kakao'] as const) test(`${provider} login pending stays inside the selected button without a status paragraph`, async ({ page }) => {
  await fixtures(page, provider)
  const states: unknown[] = []
  await page.exposeFunction('recordLoginBusy', (value: unknown) => { states.push(value) })
  await page.addInitScript(selectedProvider => {
    new MutationObserver(() => {
      const google = document.querySelector<HTMLButtonElement>('.social-login-google')
      const kakao = document.querySelector<HTMLButtonElement>('.social-login-kakao')
      const selected = selectedProvider === 'google' ? google : kakao
      const other = selectedProvider === 'google' ? kakao : google
      if (selected?.getAttribute('aria-busy') === 'true' && selected.querySelector('.social-login-spinner') && !other?.querySelector('.social-login-spinner')) {
        const record = (window as unknown as { recordLoginBusy: (value: unknown) => Promise<void> }).recordLoginBusy
        void record({ disabled: selected.disabled && other?.disabled, hasParagraph: document.body.textContent?.includes('로그인 서비스에 연결하고 있어요.') })
      }
    }).observe(document, { subtree: true, childList: true, attributes: true })
  }, provider)
  await oauth(page, provider)
  await expect.poll(() => states).toContainEqual({ disabled: true, hasParagraph: false })
})

test('Kakao callback does not show a Google or duplicate provider spinner while checking login', async ({ page }) => {
  await fixtures(page, 'kakao')
  await oauth(page, 'kakao')
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route(`${AUTH}/token**`, async route => { await pending; await route.fulfill({ json: session('kakao') }) })
  await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '카카오 로그인', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Google로 로그인', exact: true })).toBeDisabled()
  await expect(page.locator('.social-login-spinner')).toHaveCount(0)
  await expect(page.locator('.social-login[aria-busy="true"]')).toHaveCount(0)
  release()
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
})

test('policy pages link to the exact terms and privacy notice used at signup', async ({ page }) => {
  await serverDocuments(page)
  for (const document of ['terms', 'privacy']) {
    await page.goto('/' + document)
    await expect(page.getByText(`시험 운영용 임시 정책 · ${signupPolicy.version}`, { exact: true })).toBeVisible()
    if (document === 'privacy') {
      const operations = page.getByRole('complementary', { name: '현재 운영 정보' })
      await expect(operations).toContainText('일본 도쿄(ap-northeast-1)')
      await expect(operations).toContainText('정기 프로젝트 DB 백업이 제공되지 않습니다')
    }
    await page.getByRole('link', { name: '시행 전 개정안 보기' }).click()
    await expect(page.getByText('시행 전 개정안', { exact: false })).toBeVisible()
    await expect(page.getByRole('complementary', { name: '현재 운영 정보' })).toHaveCount(0)
    for (const section of publicPolicy.documents[document].sections) {
      await expect(page.getByRole('heading', { name: section.title, exact: true })).toBeVisible()
      for (const paragraph of section.paragraphs) await expect(page.getByText(paragraph, { exact: true }).first()).toBeVisible()
      for (const fact of section.facts ?? []) await expect(page.locator('.policy-facts dt').getByText(fact.label, { exact: true }).first()).toBeVisible()
    }
    const current = page.getByRole('link', { name: '현재 적용 문서 보기' })
    await expect(current).toHaveAttribute('href', `/${document}`)
    await current.click()
    await expect(page.getByText(`시험 운영용 임시 정책 · ${signupPolicy.version}`, { exact: true })).toBeVisible()
    for (const section of signupPolicy.documents[document].sections) {
      await expect(page.getByRole('heading', { name: section.title, exact: true })).toBeVisible()
      for (const paragraph of section.paragraphs) {
        await expect(page.getByText(paragraph, { exact: true })).toBeVisible()
      }
    }
  }
  await page.goto('/terms?version=2026-11-28-fixed-nickname-v2')
  await expect(page.getByText(/다른 회원은 닉네임과 친구 코드로 검색/)).toBeVisible()
  await page.goto('/terms?version=2026-10-30-trial-v1')
  await expect(page.getByText(/닉네임은 중복 사용할 수 없으며, 설정하면/)).toBeVisible()
  await page.goto('/terms?version=unknown')
  await expect(page.getByRole('heading', { name: '문서 버전을 찾을 수 없습니다' })).toBeVisible()
  await page.goto('/privacy-collection?draft=1')
  await expect(page.getByText('시행 전 개정안', { exact: false })).toBeVisible()
  await expect(page.getByText('모의매매와 대회 기록', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '현재 적용 문서 보기' }).click()
  await expect(page).toHaveURL('/privacy-collection')
  await expect(page.getByText(`시험 운영용 임시 정책 · ${signupPolicy.version}`, { exact: true })).toBeVisible()
  for (const section of signupPolicy.documents.collection.sections) {
    for (const paragraph of section.paragraphs) {
      await expect(page.getByText(paragraph, { exact: true })).toBeVisible()
    }
  }
})

test('disclaimer links to pricing methodology, licenses and the operator', async ({ page }) => {
  await page.goto('/disclaimer')
  const policy = page.locator('article.policy-page')
  await expect(policy.getByText(/실제 거래의 중개를 하지 않습니다/)).toBeVisible()
  await expect(policy.getByText(/실제 돈을 넣거나 뺄 수 없고/)).toBeVisible()
  await expect(policy.getByText(/사람과 AI 참가자의 수익률과 순위/)).toBeVisible()
  await expect(policy.getByText(/고의나 중대한 과실/)).toBeVisible()
  await expect(policy.locator('a[href="mailto:support@orne.kr"]')).toBeVisible()
  await policy.getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('heading', { name: '데이터 출처와 가격 안내', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Apache 2.0 라이선스' })).toBeVisible()
  await expect(page.getByRole('link', { name: '마켓 보기' })).toHaveCount(0)
})

test('Arena account loads actual order ticket without automatically submitting orders', async ({ page }) => {
  await fixtures(page); await arenaFixture(page, { joined: true, friendsFallback: true })
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  const orders: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && /orders/.test(request.url())) orders.push(request.url()) })
  await page.goto('/arena/trade')
  await expect(page.getByRole('form', { name: '대회 주문' })).toBeVisible()
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeVisible()
  expect(orders).toEqual([])
})

test('withdrawal needs explicit confirmation, blocks duplicate submission and clears session', async ({ page }) => {
  await fixtures(page)
  let requests = 0
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/me/withdrawal', async route => {
    requests++
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    await pending
    await route.fulfill({ status: 204 })
  })
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  await page.goto('/me/account'); await page.getByRole('button', { name: '탈퇴 안내 보기' }).click()
  expect(requests).toBe(0)
  await expect(page.getByText('거래 기록은 보존돼요')).toBeVisible()
  await expect(page.getByRole('button', { name: '확인 단계로' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
  await page.getByRole('button', { name: '확인 단계로' }).click()
  await expect(page.getByRole('button', { name: '탈퇴하기', exact: true })).toBeDisabled()
  await page.getByLabel('확인 문구').fill('탈퇴')
  await page.getByRole('button', { name: '탈퇴하기', exact: true }).click()
  await expect.poll(() => requests).toBe(1)
  await expect(page.getByRole('button', { name: '확인 중…' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '회원 탈퇴 확인' })).toBeVisible()
  release()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toHaveText('탈퇴가 완료됐어요.')
  expect(await page.evaluate(()=>localStorage.getItem('orne:auth:v1'))).toBeNull()
  expect(requests).toBe(1)
})

test('uncertain withdrawal verifies membership without posting withdrawal twice', async ({ page }) => {
  await fixtures(page)
  let requests=0, submitted=false, verifiable=false
  await page.route(`${API}/me`, route => route.fulfill(!submitted ? { json: { member, provider: 'google' } } : verifiable ? { status: 403, json: { code: 'MEMBER_WITHDRAWN' } } : { status: 503, json: { code: 'TEMPORARY_FAILURE' } }))
  await page.route('**/api/v1/me/withdrawal', route=>{requests++;submitted=true;return route.abort('failed')})
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  await page.goto('/me/account'); await page.getByRole('button', { name: '탈퇴 안내 보기' }).click()
  await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
  await page.getByRole('button', { name: '확인 단계로' }).click(); await page.getByLabel('확인 문구').fill('탈퇴')
  await page.getByRole('button', { name: '탈퇴하기', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('처리 결과를 확인하지 못했어요')
  expect(await page.evaluate(()=>!!localStorage.getItem('orne:auth:v1'))).toBe(true)
  verifiable=true; await page.getByRole('button', { name: '탈퇴 결과 다시 확인' }).click()
  await expect(page).toHaveURL('/login'); await expect(page.getByRole('status')).toHaveText('탈퇴가 완료됐어요.')
  expect(requests).toBe(1)
})

test('withdrawn member must explicitly rejoin after OAuth, never sign up or auto restore', async ({ page }) => {
  await fixtures(page)
  let restored=false, rejoins=0, signups=0
  await page.route(`${API}/me`, route=>route.fulfill(restored ? { json:{member,provider:'google'} } : { status:403,json:{code:'MEMBER_WITHDRAWN'} }))
  await page.route(`${API}/signup`, route=>{signups++;return route.fulfill({status:500})})
  await page.route(`${API}/rejoin`, route=>{rejoins++;restored=true;return route.fulfill({json:{member,provider:'google'}})})
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('heading',{name:'기존 계정으로 다시 시작할까요?'})).toBeVisible()
  await expect(page.getByRole('button',{name:'기존 계정으로 재가입'})).toBeDisabled()
  expect(rejoins).toBe(0); expect(signups).toBe(0)
  await page.goto('/login')
  await expect(page.getByRole('heading',{name:'기존 계정으로 다시 시작할까요?'})).toBeVisible()
  await page.getByRole('checkbox',{name:'기록 보존과 재가입 내용을 확인했어요'}).check()
  await page.getByRole('button',{name:'기존 계정으로 재가입'}).click()
  await expect(page.getByRole('button',{name:'프로필 메뉴',exact:true})).toBeVisible()
  expect(rejoins).toBe(1);expect(signups).toBe(0)
  await page.reload(); await expect(page.getByRole('button',{name:'프로필 메뉴',exact:true})).toBeVisible()
  expect(rejoins).toBe(1)
})

test('withdrawn member registers a fresh account only after renewed signup consent', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, publicPolicy.version)
  const fresh = { ...member, id: '52c2af1d-5ed4-4bad-9c58-687ba9378c3b' }
  let signups = 0, restores = 0
  await page.route(`${API}/me`, route => route.fulfill(signups > 0 ? { json: { member: fresh, provider: 'google' } } : { status: 403, json: { code: 'MEMBER_WITHDRAWN' } }))
  await page.route(`${API}/rejoin`, route => { restores++; return route.fulfill({ status: 500 }) })
  await page.route(`${API}/signup`, route => {
    expect(route.request().postDataJSON()).toEqual({ documentVersion: publicPolicy.version, termsAccepted: true, collectionAccepted: true, ageConfirmed: true })
    signups++
    return route.fulfill({ json: { member: fresh, provider: 'google' } })
  })
  await oauth(page)
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(/\/signup$/)
  await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toBeDisabled()
  expect(signups).toBe(0)
  await page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' }).check()
  await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '만 14세 이상입니다' }).check()
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toBeVisible()
  expect(restores).toBe(0)
  expect(signups).toBe(1)
})

test('rejoin with an old credential requires a new login and discards the old session', async ({ page }) => {
  await fixtures(page)
  await page.route(`${API}/me`, route=>route.fulfill({status:403,json:{code:'MEMBER_WITHDRAWN'}}))
  await page.route(`${API}/rejoin`, route=>route.fulfill({status:401,json:{code:'REJOIN_FRESH_AUTH_REQUIRED'}}))
  await oauth(page);await page.goto('/auth/callback?code=test-code')
  await page.getByRole('checkbox',{name:'기록 보존과 재가입 내용을 확인했어요'}).check()
  await page.getByRole('button',{name:'기존 계정으로 재가입'}).click()
  await expect(page.getByRole('button',{name:'Google로 로그인',exact:true})).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveText('다시 로그인한 뒤 재가입을 확인해 주세요.')
  expect(await page.evaluate(()=>localStorage.getItem('orne:auth:v1'))).toBeNull()
})

test('the documents follow the version the server names, and nothing shows before it is known', async ({ page }) => {
  await fixtures(page)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route(`${API}/providers`, async route => { await gate; await route.fulfill({ json: { enabled: true, providers: [], documentVersion: memberDataPolicy.version } }) })
  await page.goto('/privacy')
  await expect(page.getByRole('status', { name: '안내를 불러오는 중' })).toBeVisible()
  await expect(page.getByText(signupPolicy.version, { exact: false })).toHaveCount(0)
  release()
  await expect(page.getByText(`시험 운영용 임시 정책 · ${memberDataPolicy.version}`, { exact: true })).toBeVisible()
  await expect(page.getByText(memberDataPolicy.documents.privacy.sections[1].paragraphs[0], { exact: true })).toBeVisible()
  await page.goto(`/privacy-collection?version=${signupPolicy.version}`)
  await expect(page.getByText(`시험 운영용 임시 정책 · ${signupPolicy.version}`, { exact: true })).toBeVisible()
  // The public documents are in force: nothing is announced, and an old draft link shows them too.
  await serverDocuments(page, publicPolicy.version)
  for (const path of ['/privacy', '/privacy?draft=1']) {
    await page.goto(path)
    await expect(page.getByText(`문서 버전 ${publicPolicy.version}`, { exact: true })).toBeVisible()
    await expect(page.getByText('시험 운영용', { exact: false })).toHaveCount(0)
    await expect(page.getByText('시행 전 개정안', { exact: false })).toHaveCount(0)
    await expect(page.getByRole('complementary', { name: '현재 운영 정보' })).toHaveCount(0)
  }
  await serverDocuments(page, 'some-later-version')
  await page.goto('/terms')
  await expect(page.getByRole('alert')).toContainText('새 버전')
  await page.route(`${API}/providers`, route => route.fulfill({ status: 503, json: {} }))
  await page.goto('/terms')
  await expect(page.getByRole('alert')).toContainText('불러오지 못했어요')
  await serverDocuments(page)
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(page.getByText(`시험 운영용 임시 정책 · ${signupPolicy.version}`, { exact: true })).toBeVisible()
})

test('signup shows the member data points before consent and explains why it is refused', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, publicPolicy.version)
  await page.route(`${API}/me`, route => route.fulfill({ status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } }))
  let code = 'SIGNUP_RESTRICTED_AFTER_SUSPENSION'
  const versions: string[] = []
  await page.route(`${API}/signup`, route => { versions.push(route.request().postDataJSON().documentVersion); return route.fulfill({ status: code === 'ACCOUNT_ERASURE_PENDING' ? 409 : 403, json: { code } }) })
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  const points = page.getByRole('region', { name: '동의하기 전에 확인해 주세요' })
  for (const text of ['같은 대회 재참가 방지', '이용정지 중 탈퇴한 회원의 재가입 제한', '접속 기록 3개월', '동의를 거부할 권리']) await expect(points.getByText(text, { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '개인정보 수집·이용 안내 읽기' })).toHaveAttribute('href', `/privacy-collection?version=${publicPolicy.version}`)
  await page.getByRole('checkbox', { name: '아래 항목에 모두 동의해요' }).check()
  await page.getByRole('checkbox', { name: '만 14세 이상입니다' }).check()
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  await expect(page.getByRole('alert')).toContainText('정지 기간이 끝날 때까지 다시 가입할 수 없어요')
  code = 'ACCOUNT_ERASURE_PENDING'
  await page.getByRole('button', { name: '동의하고 가입하기' }).click()
  // Only a new login can start over, so the old one is dropped.
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toContainText('다시 로그인해 가입해 주세요')
  expect(await page.evaluate(() => localStorage.getItem('orne:auth:v1'))).toBeNull()
  expect(versions).toEqual([publicPolicy.version, publicPolicy.version])
})

test('an unknown document version blocks signup and asks for a refresh', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, 'some-later-version')
  await page.route(`${API}/me`, route => route.fulfill({ status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } }))
  await oauth(page); await page.goto('/auth/callback?code=test-code')
  await expect(page.getByRole('button', { name: '새로고침', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '동의하고 가입하기' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '가입하지 않고 나가기', exact: true })).toBeEnabled()
})

test('withdrawal states the member data terms and reports each answer', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, publicPolicy.version)
  let answer: { status: number; json?: object } = { status: 503, json: { code: 'WITHDRAWAL_UNAVAILABLE' } }
  await page.route('**/api/v1/me/withdrawal', route => route.fulfill(answer))
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  const open = async () => {
    await page.goto('/me/account'); await page.getByRole('button', { name: '탈퇴 안내 보기' }).click()
    await expect(page.getByText('바로 지워지고 되돌릴 수 없어요')).toBeVisible()
    await expect(page.getByText('채팅에 쓴 글', { exact: false })).toBeVisible()
    await expect(page.getByText('그 대회에는 다시 참가할 수 없어요', { exact: false })).toBeVisible()
    await expect(page.getByText('거래 기록은 보존돼요')).toHaveCount(0)
    await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
    await page.getByRole('button', { name: '확인 단계로' }).click(); await page.getByLabel('확인 문구').fill('탈퇴')
  }
  const submit = page.getByRole('button', { name: '탈퇴하기', exact: true })
  await open(); await submit.click()
  await expect(page.getByRole('alert')).toContainText('계정은 그대로예요')
  answer = { status: 409, json: { code: 'MEMBER_STATUS_CHANGED' } }
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('새로고침한 뒤 다시 시도')
  await expect(submit).toBeDisabled()
  await expect(page.getByRole('button', { name: '새로고침', exact: true })).toBeVisible()
  answer = { status: 202, json: { status: 'received' } }
  await open(); await submit.click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText('탈퇴 요청을 접수했어요')
})

test('a suspended member can only ask for withdrawal, and the login goes with the request or without it', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, publicPolicy.version)
  await page.route(`${API}/me`, route => route.fulfill({ status: 403, json: { code: 'MEMBER_SUSPENDED' } }))
  const answers = [503, 202], requests: string[] = []
  await page.route('**/api/v1/me/withdrawal', route => {
    requests.push(route.request().headers().authorization)
    const status = answers.shift()
    return route.fulfill(status === 202 ? { status, json: { status: 'received' } } : { status, json: { code: 'TEMPORARY_FAILURE' } })
  })
  const stored = () => page.evaluate(() => localStorage.getItem('orne:auth:v1'))
  const ask = page.getByRole('button', { name: '탈퇴 요청하기', exact: true })
  const login = async () => { await oauth(page); await page.goto('/auth/callback?code=test-code'); await expect(page.getByRole('alert')).toContainText('이용이 제한된 계정이에요') }
  await login()
  await ask.click()
  await expect(page.getByText('남은 정지 기간(최대 1년) 동안에는 다시 가입할 수 없어요', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(ask).toHaveCount(0)
  await expect.poll(stored).toBeNull()
  // Leaving the login page drops it too, and no member screen opens.
  await login()
  await expect(ask).toBeVisible()
  await page.getByRole('link', { name: '로그인 없이 둘러보기' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('button', { name: '프로필 메뉴', exact: true })).toHaveCount(0)
  await expect.poll(stored).toBeNull()
  expect(requests).toEqual([])
  await login()
  await ask.click()
  await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
  await page.getByRole('button', { name: '확인 단계로' }).click(); await page.getByLabel('확인 문구').fill('탈퇴')
  await page.getByRole('button', { name: '탈퇴하기', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('접수됐는지 확인하지 못했어요')
  await page.getByRole('button', { name: '다시 요청하기' }).click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText('탈퇴 요청을 접수했어요')
  await expect.poll(stored).toBeNull()
  expect(requests).toHaveLength(2)
  expect(requests[0]).toMatch(/^Bearer /)
  // With the trial documents nothing changes: no request, and the login is dropped at once.
  await serverDocuments(page)
  await login()
  await expect(ask).toHaveCount(0)
  await expect.poll(stored).toBeNull()
})

test('a lost withdrawal answer is settled by the account being unknown', async ({ page }) => {
  await fixtures(page)
  await serverDocuments(page, publicPolicy.version)
  let submitted = false
  await page.route(`${API}/me`, route => route.fulfill(submitted ? { status: 404, json: { code: 'MEMBER_NOT_REGISTERED' } } : { json: { member, provider: 'google' } }))
  await page.route('**/api/v1/me/withdrawal', route => { submitted = true; return route.abort('failed') })
  await page.addInitScript(data => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('orne:auth:v1', JSON.stringify(data)) } }, session())
  await page.goto('/me/account'); await page.getByRole('button', { name: '탈퇴 안내 보기' }).click()
  await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
  await page.getByRole('button', { name: '확인 단계로' }).click(); await page.getByLabel('확인 문구').fill('탈퇴')
  await page.getByRole('button', { name: '탈퇴하기', exact: true }).click()
  await expect(page).toHaveURL('/login'); await expect(page.getByRole('status')).toHaveText('탈퇴가 완료됐어요.')
})

test('previewed documents send no signup or withdrawal request', async ({ page }) => {
  await fixtures(page)
  const posts: string[] = []
  page.on('request', request => { if (/\/(signup|withdrawal)$/.test(request.url()) && request.method() === 'POST') posts.push(request.url()) })
  for (const version of ['v4', 'v6']) {
    await page.goto(`/signup?preview=1&documents=${version}`)
    await expect(page.getByText('접속 기록 3개월', { exact: true })).toBeVisible()
  }
  await page.addInitScript(data => localStorage.setItem('orne:auth:v1', JSON.stringify(data)), session())
  for (const path of ['/preview/withdrawal?documents=v4', '/me/account?documents=v6']) {
    await page.goto(path)
    if (path.startsWith('/me')) await page.getByRole('button', { name: '탈퇴 안내 보기' }).click()
    await expect(page.getByText('바로 지워지고 되돌릴 수 없어요')).toBeVisible()
    await page.getByRole('checkbox', { name: '탈퇴 처리와 기록 보존 내용을 확인했어요' }).check()
    await page.getByRole('button', { name: '확인 단계로' }).click(); await page.getByLabel('확인 문구').fill('탈퇴')
    await page.getByRole('button', { name: '탈퇴하기', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
  }
  expect(posts).toEqual([])
})
