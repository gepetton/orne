import { test, expect, marketFixtures } from '../../tests/market-browser-fixture'
import { arenaFixture, arenaSession, contestId } from '../../tests/arena-fixture'
import { adminSession } from '../../tests/admin-fixture'

const screens = [
  { name: 'market', path: '/', ready: '.market-featured-item [data-price-value]' },
  { name: 'detail', path: '/markets/demo-aapl-usdc', ready: '.candle-legend time' },
  { name: 'category', path: '/markets/category/stocks', ready: '.home-asset-grid' },
  { name: 'macro', path: '/macro', ready: '.macro-full' },
  { name: 'settings', path: '/settings', ready: '.theme-option' },
  { name: 'login', path: '/login', ready: 'button[aria-label="카카오 로그인"]' },
  { name: 'practice-gate', path: '/practice', ready: '.feature-login-panel', settled: '.guest-trading-market .asset-detail' },
  { name: 'arena', path: '/competitions/trade?contest=' + contestId, ready: '.arena-equity', settled: '.candle-toolbar' },
  { name: 'my-page', path: '/me', ready: '.my-contest-row' },
  { name: 'account', path: '/me/account', ready: '.account-section' },
  { name: 'friends', path: '/friends', ready: '.friends-layout' },
  { name: 'admin', path: '/admin', ready: 'nav[aria-label="관리자 메뉴"]' },
  { name: 'about', path: '/about', ready: '.about-page' },
]
const memberScreens = new Set(['arena', 'my-page', 'account', 'friends'])

for (const width of [1440, 390]) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} ${theme}`, () => {
      test.use({ viewport: { width, height: width === 390 ? 844 : 1000 }, colorScheme: theme })
      for (const screen of screens) {
        test(screen.name, async ({ page }) => {
          await page.clock.setFixedTime(new Date('2026-11-20T22:00:00Z'))
          await page.addInitScript(value => localStorage.setItem('orne:theme', value), theme)
          await page.route('**/site-status.json', route => route.fulfill({ json: { maintenance: false } }))
          await marketFixtures(page)
          if (memberScreens.has(screen.name)) {
            await arenaSession(page)
            await arenaFixture(page, { joined: true })
          }
          if (screen.name === 'admin') await adminSession(page)
          await page.goto(screen.path)
          await expect(page.locator(screen.ready).first()).toBeVisible()
          // The gate renders before its lazy trading background; capture once the chart has drawn.
          if ('settled' in screen) await expect(page.locator(screen.settled).first()).toBeAttached()
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await page.evaluate(async () => {
            await document.fonts.ready
            await Promise.all(Array.from(document.images, image => {
              image.loading = 'eager'
              return image.decode().catch(() => undefined)
            }))
          })
          await expect(page).toHaveScreenshot(`${screen.name}-${width}-${theme}.png`, {
            fullPage: true, animations: 'disabled', threshold: 0, maxDiffPixels: 0,
          })
        })
      }
    })
  }
}
