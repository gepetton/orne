import { requiredFixture } from './required-fixture'
import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { readFileSync } from 'node:fs'
import { adminSession } from './admin-fixture'
import middleware from '../middleware'

let api: Server, gateway: Server, origin = '', enabled = true, failure = false
let statusReads = 0, responseDelayMs = 0, rateLimited = false
const listen = (server: Server) => new Promise<string>(resolve => server.listen(0, '127.0.0.1', () => { const address = server.address(); resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`) }))
test.beforeEach(async () => {
  statusReads = 0; responseDelayMs = 0; rateLimited = false; enabled = true; failure = false
  api = createServer((_, response) => {
    statusReads++
    if (rateLimited) { response.writeHead(429, { 'Retry-After': '3' }); response.end(); return }
    setTimeout(() => {
      response.writeHead(failure ? 503 : 200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ maintenance: enabled }))
    }, responseDelayMs)
  })
  process.env.ORNE_API_ORIGIN = await listen(api)
  gateway = createServer(async (request, response) => {
    try {
      const headers = new Headers()
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === 'string') headers.set(name, value)
      }
      const result = await middleware(new Request(`${origin}${request.url}`, { method: request.method, headers }))
      if (result.headers.get('x-middleware-next') === '1') {
        const headers = Object.fromEntries(result.headers)
        if (new URL(requiredFixture(request.url), origin).pathname === '/robots.txt') {
          response.writeHead(200, { ...headers, 'Content-Type': 'text/plain' })
          response.end(readFileSync('public/robots.txt'))
        } else {
          response.writeHead(200, headers)
          response.end('Service application')
        }
        return
      }
      response.writeHead(result.status, Object.fromEntries(result.headers)); response.end(await result.text())
    } catch { response.writeHead(500); response.end() }
  })
  origin = await listen(gateway)
})
test.afterEach(async () => { await Promise.all([new Promise<void>(resolve => gateway.close(() => resolve())), new Promise<void>(resolve => api.close(() => resolve()))]) })
test('concurrent visitors share the status read and rejected market-view requests do not reach it', async ({ request }) => {
  const path = origin + '/market-view/domestic-stock-history'
  expect((await request.get(path)).status()).toBe(403)
  expect((await request.get(path + '?bad=1')).status()).toBe(400)
  expect((await request.post(path)).status()).toBe(405)
  expect((await request.get(origin + '/login')).status()).toBe(200)
  expect(statusReads).toBe(0)
  enabled = false; responseDelayMs = 100
  const paths = ['/', '/practice', '/site-status.json', '/markets/sk-hynix']
  const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => request.get(origin + paths[i % paths.length])))
  expect(replies.map(r => r.status())).toEqual(Array(20).fill(200))
  expect(statusReads).toBe(1)
  expect((await request.get(origin + '/')).status()).toBe(200)
  expect(statusReads).toBe(1)
})
test('status rate limiting closes service paths and respects the upstream cooldown', async ({ request }) => {
  enabled = false; rateLimited = true
  const check = () => request.get(origin + '/site-status.json')
  expect((await check()).status()).toBe(503)
  rateLimited = false
  await new Promise(resolve => setTimeout(resolve, 2200))
  expect((await check()).status()).toBe(503)
  expect(statusReads).toBe(1)
  await expect.poll(async () => (await check()).status()).toBe(200)
  expect(statusReads).toBe(2)
})
test('crawl policy stays readable during maintenance and private routes send noindex', async ({ request }) => {
  for (const maintenance of [true, false]) {
    enabled = maintenance
    const robots = await request.get(origin + '/robots.txt')
    expect(robots.status()).toBe(200)
    expect(robots.headers()['content-type']).toContain('text/plain')
    expect((await request.get(origin + '/sitemap.xml')).status()).toBe(200)
    const policy = await robots.text()
    expect(policy).toContain('Disallow: /market-view/')
    expect(policy).not.toContain('Disallow: /markets')
    for (const path of ['/login', '/auth/callback', '/admin/catalog', '/me/overview', '/practice', '/arena/trade', '/calendar', '/site-status.json']) {
      expect((await request.head(origin + path)).headers()['x-robots-tag']).toContain('noindex')
    }
    for (const path of ['/', '/markets/sk-hynix', '/privacy', '/about']) {
      expect((await request.head(origin + path)).headers()['x-robots-tag']).toBeUndefined()
    }
  }
})
test('routing HTTP returns 503 for all service paths and keeps admin and auth reachable', async ({ request }) => {
  enabled = true; failure = false
  for (const path of ['/', '/practice', '/arena/trade', '/calendar', '/about', '/index.html', '/admin-fake', '/assets/fake.html', '/disclaimer/private']) {
    const response = await request.get(`${origin}${path}`)
    expect(response.status()).toBe(503); expect(response.headers()['cache-control']).toBe('no-store')
    expect(await response.text()).toContain('서비스 점검 중입니다'); expect(await response.text()).not.toContain('<script')
  }
  for (const path of ['/admin', '/admin/catalog', '/login', '/auth/callback', '/assets/index.js', '/privacy', '/terms', '/privacy-collection', '/disclaimer', '/data-sources', '/licenses/lightweight-charts-LICENSE.txt', '/licenses/lightweight-charts-NOTICE.txt']) {
    expect((await request.get(`${origin}${path}`)).status()).toBe(200)
  }
  expect((await request.head(`${origin}/`)).status()).toBe(503)
})
test('the font stylesheet and its fonts load during maintenance and nothing else under tokens does', async ({ request }) => {
  const css = readFileSync('public/tokens/fonts.css', 'utf8')
  const fonts = [...css.matchAll(/url\('([^']+)'\)/g)].map(match => new URL(requiredFixture(match[1]), `${origin}/tokens/fonts.css`).pathname)
  expect(fonts.length).toBeGreaterThan(0)
  for (const path of ['/tokens/fonts.css', '/tokens/tokens.css', ...fonts]) expect((await request.get(origin + path)).status(), path).toBe(200)
  for (const path of ['/tokens/', '/tokens/design-tokens.json', '/tokens/fonts.css/x', '/tokens/x/fonts.css', '/x/tokens/fonts.css']) expect((await request.get(origin + path)).status(), path).toBe(503)
})
test('routing HTTP observes maintenance changes on expiry and never reuses an expired open state on failure', async ({ request }) => {
  enabled = false; failure = false
  expect((await request.get(`${origin}/practice`)).status()).toBe(200)
  expect(await (await request.get(`${origin}/site-status.json`)).json()).toMatchObject({ maintenance: false })
  enabled = true
  await expect.poll(async () => (await request.get(`${origin}/practice`)).status()).toBe(503)
  enabled = false
  await expect.poll(async () => (await request.get(`${origin}/practice`)).status()).toBe(200)
  failure = true; responseDelayMs = 100
  await new Promise(resolve => setTimeout(resolve, 2100))
  expect((await request.get(`${origin}/practice`)).status()).toBe(503)
  expect(await (await request.get(`${origin}/site-status.json`)).json()).toEqual({ maintenance: true, unavailable: true })
  const sameOriginFetch = { headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty' } }
  expect((await request.get(origin + '/market-view/domestic-stock-history', sameOriginFetch)).status()).toBe(503)
  expect((await request.get(origin + '/market-view/usd-krw', sameOriginFetch)).status()).toBe(204)
  expect((await request.get(`${origin}/admin`)).status()).toBe(200)
  failure = false
})
test('admin switch confirms and replays a lost result without another command', async ({ page }) => {
  await adminSession(page)
  let state = { maintenance: true, version: 0, updatedAt: '2026-11-13T01:00:00Z' }
  const writes: Record<string, unknown>[] = []
  await page.route('https://api.orne.test/api/v1/admin/maintenance**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: state })
    const body = route.request().postDataJSON(); writes.push(body)
    state = { ...state, maintenance: false, version: 1 }
    if (writes.length === 1) return route.abort('failed')
    return route.fulfill({ json: { after: state } })
  })
  await page.goto('/admin')
  const toggle = page.getByRole('switch', { name: '사이트 점검' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  expect(writes).toHaveLength(0)
  await page.getByLabel('처리 사유').fill('서비스 점검 완료')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  expect(writes).toHaveLength(2); expect(writes[1]).toEqual(writes[0])
  expect(writes[0]).toMatchObject({ expectedVersion: 0, data: { maintenance: false }, reason: '서비스 점검 완료' })
})
test('open browser detects maintenance on focus and recovers when disabled', async ({ page }) => {
  let active = false
  await page.route('**/site-status.json', route => route.fulfill({ json: { maintenance: active } }))
  await page.route('https://api.orne.test/**', route => route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toHaveCount(0)
  await expect(page.locator('header').first()).toBeVisible()
  active = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
  await expect(page.locator('header')).toHaveCount(0)
  active = false
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('header').first()).toBeVisible()
})
test('admin settings failure never presents an enabled switch', async ({ page }) => {
  await adminSession(page)
  await page.goto('/admin')
  await expect(page.getByRole('switch', { name: '사이트 점검' })).toBeDisabled()
})

test('browser status failure keeps service components unmounted', async ({ page }) => {
  let apiCalls = 0
  await page.route('**/site-status.json', route => route.fulfill({ status: 503, json: {} }))
  await page.route('https://api.orne.test/**', route => { apiCalls++; return route.fulfill({ status: 503, json: {} }) })
  await page.goto('/practice')
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
  await expect(page.locator('header')).toHaveCount(0)
  expect(apiCalls).toBe(0)
})

const move = (page: import('@playwright/test').Page, path: string) => page.evaluate(to => { history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
test('first visit shows nothing until the status read lands', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/site-status.json', async route => { await held; await route.fulfill({ json: { maintenance: false } }) })
  await page.route('https://api.orne.test/**', route => route.fulfill({ status: 503, json: {} }))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByLabel('서비스 상태 확인')).toBeAttached()
  await expect(page.locator('header')).toHaveCount(0)
  release()
  await expect(page.locator('header').first()).toBeVisible()
})
test('an open app stays mounted across moves and still closes when maintenance starts', async ({ page }) => {
  let active = false, reads = 0
  await page.route('**/site-status.json', route => { reads++; return route.fulfill({ json: { maintenance: active } }) })
  await page.route('https://api.orne.test/**', route => route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }))
  await page.goto('/')
  await expect(page.locator('header').first()).toBeVisible()
  await page.evaluate(() => {
    const marked = window as unknown as { header: Element | null, blank: boolean }
    marked.header = document.querySelector('header'); marked.blank = false
    new MutationObserver(() => { if (document.querySelector('[aria-label="서비스 상태 확인"]')) marked.blank = true }).observe(document.body, { childList: true, subtree: true })
  })
  const before = reads
  await move(page, '/practice')
  await expect.poll(() => reads).toBe(before + 1)
  expect(await page.evaluate(() => { const marked = window as unknown as { header: Element | null, blank: boolean }; return { same: marked.header === document.querySelector('header'), blank: marked.blank } })).toEqual({ same: true, blank: false })
  active = true
  await move(page, '/')
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
  await expect(page.locator('header')).toHaveCount(0)
})
test('a closed or unverified state is read again before a move shows the service', async ({ page }) => {
  let failing = true
  await page.route('**/site-status.json', route => failing ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: { maintenance: false } }))
  await page.route('https://api.orne.test/**', route => route.fulfill({ status: 503, json: {} }))
  await page.goto('/practice')
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
  await move(page, '/')
  await expect(page.getByRole('heading', { name: '서비스 점검 중입니다' })).toBeVisible()
  await expect(page.locator('header')).toHaveCount(0)
  failing = false
  await move(page, '/practice')
  await expect(page.locator('header').first()).toBeVisible()
})
