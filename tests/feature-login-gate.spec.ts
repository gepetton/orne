import { requiredFixture } from './required-fixture'
import { test, expect } from '@playwright/test'
import { arenaFixture, arenaSession } from './arena-fixture'
import { controlDomesticKrwStream } from './domestic-stock-fixture'

test('mobile guest gate hides the top header and restores it when returning to the market', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('https://api.orne.test/api/v1/**', route => route.fulfill({ status: 503 }))
  const header = page.locator('.app-header')
  const surface = page.locator('.mobile-status-surface')
  const tabs = page.getByRole('navigation', { name: '서비스 메뉴' })
  const overlay = page.locator('.feature-login-overlay')
  const brand = header.getByRole('link', { name: 'ORNE' })
  // Practice and the Arena main open to guests; the Arena trading screen keeps the login gate.
  const name = '오르네 Arena'
  for (const inset of [0, 59]) {
    await page.goto('/arena/trade?contest=test')
    await page.evaluate(px => document.documentElement.style.setProperty('--mobile-safe-top', px + 'px'), inset)
    {
      await expect(overlay).toBeVisible()
      await expect(surface).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(header).toHaveCSS('height', '0px')
      await expect(brand).toBeHidden()
      await expect(header.getByRole('link', { name: '로그인', exact: true })).toBeHidden()
      await expect(tabs.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page')
      await expect(overlay.getByRole('link', { name: '로그인', exact: true })).toBeVisible()
      await expect(overlay.locator('.feature-login-veil')).toHaveCSS('backdrop-filter', 'blur(8px)')
      await expect(overlay.locator('.feature-login-veil')).toHaveCSS('background-color', 'color(srgb 0 0 0 / 0.32)')
      await expect(overlay.locator('.feature-login-panel')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(page.locator('.feature-login-preview')).toHaveAttribute('inert', '')
      expect(await surface.boundingBox()).toMatchObject({ y: 0, height: Math.max(12, inset) })
      expect(requiredFixture((await overlay.boundingBox())).y).toBe(Math.max(12, inset))
      await tabs.getByRole('link', { name: '마켓', exact: true }).click()
      await expect(overlay).toHaveCount(0)
      await expect(brand).toBeVisible()
      await expect(header).toHaveCSS('height', '48px')
      await expect(header).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await page.evaluate(() => window.scrollTo(0, 240))
      await expect(surface).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(surface).toHaveCSS('height', inset + 'px')
    }
  }
})

for (const path of ['/calendar?date=2026-11-06&country=us#schedule', '/calendar/bea-test', '/arena/trade?contest=test']) {
  test(`guest gate preserves destination and blocks background interaction: ${path}`, async ({ page }) => {
    const requests: string[] = []
    const writes: string[] = []
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('https://api.orne.test/api/v1/**', route => { requests.push(route.request().url()); if (route.request().method() !== 'GET') writes.push(route.request().url()); return route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }) })
    await page.goto(path)
    const gate = page.locator('.feature-login-gate')
    await expect(gate.getByRole('heading', { name: '로그인 후 이용하세요' })).toBeVisible()
    const preview = gate.locator('.feature-login-preview')
    await expect(preview).toHaveAttribute('inert', '')
    await expect(preview).toHaveAttribute('aria-hidden', 'true')
    await expect(preview).toHaveCSS('filter', 'none')
    await expect(gate.locator('.feature-login-veil')).toHaveCSS('backdrop-filter', 'blur(8px)')
    await expect(preview).toHaveCSS('opacity', '1')
    await expect(gate.locator('.feature-login-veil')).toHaveCSS('background-color', 'color(srgb 0 0 0 / 0.56)')
    const overlay = gate.locator('.feature-login-overlay')
    const bounds = requiredFixture(await overlay.boundingBox())
    expect(bounds.x).toBe(0)
    expect(bounds.width).toBe(1440)
    const header = page.locator('.app-header')
    const headerBounds = requiredFixture(await header.boundingBox())
    expect(bounds.y).toBe(headerBounds.height)
    expect(bounds.y + bounds.height).toBe(1000)
    await expect(page.locator('.site-footer')).toHaveAttribute('inert', '')
    await expect(header).not.toHaveAttribute('inert', '')
    await expect(header).toHaveAttribute('data-login-gate', 'true')
    await expect(header).toHaveCSS('color', 'rgb(255, 255, 255)')
    expect(await header.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('color(srgb 0.44 0.44 0.44)')
    expect(await overlay.evaluate(el => Number(getComputedStyle(el).zIndex))).toBeLessThan(30)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    expect(await overlay.boundingBox()).toEqual(bounds)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => requests.length).toBeGreaterThan(0)
    expect(requests.some(url => url.includes('/me/'))).toBe(false)
    expect(writes).toEqual([])
    await gate.getByRole('link', { name: '로그인', exact: true }).focus()
    await page.keyboard.press('Tab')
    expect(await preview.evaluate(el => el.contains(document.activeElement))).toBe(false)
    await gate.getByRole('link', { name: '로그인', exact: true }).click()
    await expect(page).toHaveURL('/login')
    expect(await page.evaluate(() => window.history.state.usr.returnTo)).toBe(path)
    await page.goBack()
    await expect(gate).toBeVisible()
    await header.getByRole('link', { name: '마켓', exact: true }).click()
    await expect(page).toHaveURL('/')
    await expect(gate).toHaveCount(0)
    await expect(page.locator('.site-footer')).not.toHaveAttribute('inert', '')
    await expect(page.locator('.app-header')).toBeVisible()
    await expect(page.locator('.app-header')).not.toHaveAttribute('inert', '')
    await expect(page.locator('.app-header')).toHaveAttribute('data-login-gate', 'false')
    expect(errors).toEqual([])
  })
}

test('pending member lookup keeps preview without flashing a login wall, then opens real calendar', async ({ page }) => {
  await arenaSession(page)
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  await page.route('https://api.orne.test/api/v1/auth/**', async route => { await ready; await route.fallback() })
  await page.goto('/calendar?date=2026-11-06')
  await expect(page.locator('.feature-login-pending')).toBeVisible()
  await expect(page.getByRole('heading', { name: '로그인 후 이용하세요' })).toHaveCount(0)
  await expect(page.locator('.feature-login-content a')).toHaveCount(0)
  release()
  await expect(page.getByRole('heading', { name: '등록된 일정이 없습니다' })).toBeVisible()
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
})

test('guest calendar renders actual response behind the gate', async ({ page }) => {
  await page.route('https://api.orne.test/api/v1/releases**', route => route.fulfill({ json: { items: [{ id: 'bea-real', title: 'API에서 받은 일정', country: 'US', scheduledAt: '2026-11-06T13:30:00Z', scheduledDate: '2026-11-06', scheduledEndDate: '2026-11-06', timePrecision: 'minute', status: 'scheduled', sourceUrl: 'https://www.bea.gov/', attribution: 'BEA', sourceTimezone: 'America/New_York' }] } }))
  await page.goto('/calendar?date=2026-11-06')
  await expect(page.locator('.feature-login-preview .calendar-live-table')).toContainText('API에서 받은 일정')
  await expect(page.getByRole('link', { name: 'API에서 받은 일정' })).toHaveCount(0)
})

test('guest Arena main shows public competition and rankings, and joining asks for login', async ({ page }) => {
  const fixture = await arenaFixture(page)
  await page.goto('/arena?filter=bot')
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
  await expect(page.locator('.leaderboard')).toContainText('느린복리')
  await page.getByRole('button', { name: '친구', exact: true }).click()
  await expect(page.getByRole('link', { name: '로그인하고 친구 순위 보기' })).toBeVisible()
  expect(fixture.requested.some(path => path.startsWith('/me/'))).toBe(false)
  const join = page.getByRole('link', { name: '참가하기' })
  if (await join.count()) {
    await join.first().click()
    await expect(page).toHaveURL('/login')
  }
  expect(fixture.joins()).toBe(0)
  // The legacy trade view leads to the trading screen, which still asks for login.
  await page.goto('/arena?view=trade')
  await expect(page).toHaveURL(/\/arena\/trade/)
  await expect(page.getByRole('heading', { name: '로그인 후 이용하세요' })).toBeVisible()
})

test('guest practice fetches live prices and candles without personal account queries', async ({ page }) => {
  const requests: string[] = []
  const time = Date.parse('2026-11-25T06:00:00Z')
  await page.clock.install({ time })
  await page.route('https://api.orne.test/api/v1/**', route => {
    const url = new URL(route.request().url()); requests.push(url.pathname)
    return route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
  })
  // Registered after the catch-all so its site-status answer, which turns the display socket on, wins.
  const stream = await controlDomesticKrwStream(page)
  await page.goto('/practice')
  const instrumentId = 'binance:SAMSUNGUSDT', sourceInstrument = 'hyperliquid:xyz:SMSN'
  const minute = time / 1000
  await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument: instrumentId }))
  await stream.send('snapshot', {
    items: [{ instrumentId, sourceInstrument, state: 'available', value: '189500', asOf: new Date(time).toISOString(),
      fxObservedAt: new Date(time - 1000).toISOString(), expiresAt: new Date(time + 29000).toISOString() }],
    bars: { [sourceInstrument]: [[minute - 60, 188900, 189200, 188900, 189000], [minute, 189000, 189600, 189000, 189500]] },
  }, instrumentId)
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
  await expect(page.locator('.terminal-current-quote [data-price-value]')).toHaveAttribute('data-price-value', '189500')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
  await expect(page.getByRole('region', { name: '내 계좌' })).toHaveCount(0)
  await page.getByRole('button', { name: '내역', exact: true }).click()
  await expect(page.getByRole('form', { name: '개인 모의매매 주문' })).toContainText('로그인하면 주문 내역을 볼 수 있어요.')
  // Ordering asks for login and returns to the same instrument without submitting anything.
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await page.getByRole('link', { name: '로그인하고 매도하기' }).click()
  await expect(page).toHaveURL('/login')
  expect(await page.evaluate(() => window.history.state.usr.returnTo)).toBe('/practice')
  expect(requests.some(path => path.includes('/me/'))).toBe(false)
})

test('OAuth callback restores gated calendar query and hash', async ({ page }) => {
  const id = 'a0000000-0000-0000-0000-000000000001', exp = Math.floor(Date.now() / 1000) + 3600
  const member = { id, createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T00:00:00Z' }
  const access_token = `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, exp, aud: 'authenticated' })).toString('base64url')}.test`
  await page.route('https://auth.orne.test/auth/v1/authorize**', route => route.fulfill({ body: 'OAuth fixture' }))
  await page.route('https://auth.orne.test/auth/v1/token**', route => route.fulfill({ json: { access_token, refresh_token: 'test-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user: { id, aud: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {}, created_at: member.createdAt } } }))
  await page.route('https://api.orne.test/api/v1/**', route => route.fulfill({ json: route.request().url().includes('/auth/') ? { member, provider: 'google' } : { items: [] } }))
  const target = '/calendar?date=2026-11-06&country=us#schedule'
  await page.goto(target)
  await page.locator('.feature-login-gate').getByRole('link', { name: '로그인', exact: true }).click()
  await page.getByRole('button', { name: 'Google로 로그인', exact: true }).click()
  await page.waitForURL('https://auth.orne.test/auth/v1/authorize**')
  await page.goto('/auth/callback?code=test-code')
  await expect(page).toHaveURL(target)
  await expect(page.getByRole('heading', { name: '등록된 일정이 없습니다' })).toBeVisible()
  await expect(page.locator('.feature-login-gate')).toHaveCount(0)
})
