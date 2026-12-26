import { requiredFixture } from './required-fixture'
import { expect, marketFixtures, test } from './market-browser-fixture'
import AxeBuilder from '@axe-core/playwright'
import { quotePriceText } from './quote-price'

const screenshotRoot = process.env.ORNE_SCREENSHOTS
test('previous brand preferences migrate once without replacing existing preferences', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('offbell:locale', 'ko')
    localStorage.setItem('offbell:theme', 'dark')
    localStorage.setItem('offbell:saved', '["demo-smsn-usdc"]')
    localStorage.setItem('orne:theme', 'light')
    sessionStorage.setItem('offbell:expanded-indicators', '["oil"]')
  })
  await page.goto('/markets')
  // The current product is Korean-only; theme verifies new-key precedence.
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => ({
    saved: localStorage.getItem('orne:saved'),
    oldSaved: localStorage.getItem('offbell:saved'),
    oldTheme: localStorage.getItem('offbell:theme'),
    oldSections: sessionStorage.getItem('offbell:expanded-indicators'),
  }))).toEqual({ saved: '["demo-smsn-usdc"]', oldSaved: null, oldTheme: null, oldSections: null })
})

test.beforeEach(async ({ page }) => { await marketFixtures(page) })

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

for (const width of [390, 1440]) for (const theme of ['light', 'dark']) for (const storedLocale of ['ko', 'en']) {
  test(`market layout and accessibility at ${width}px in ${theme} with saved locale ${storedLocale}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1050 })
    await page.addInitScript(({ theme, storedLocale }) => {
      localStorage.setItem('orne:theme', theme)
      localStorage.setItem('orne:locale', storedLocale)
    }, { theme, storedLocale })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    await expect(page.getByRole('heading', { name: width < 1180 ? '주요 종목' : '국내주식' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
    await expect(page.locator('[data-market-card="demo-aapl-usdc"]').getByRole('img', { name: '123.45', exact: true })).toBeVisible()
    await expect(page.locator('.home-route .candle-chart')).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => [...document.fonts].some(font => font.family === 'Pretendard' && font.status === 'loaded'))).toBe(true)
    await noOverflow(page)
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([])
    if (screenshotRoot) await page.screenshot({ path: `${screenshotRoot}/markets-${width}-${theme}-${storedLocale}.png`, fullPage: true })
    await page.goto('/markets/apple')
    await expect(page.getByRole('region', { name: '캔들 차트' }).locator('canvas').first()).toBeVisible()
    await noOverflow(page)
    expect(errors).toEqual([])
  })
}

test('chart period and keyboard inspection leave the live quote unchanged', async ({ page }) => {
  await page.goto('/markets/apple')
  const quote = page.getByTestId('quote-price')
  const change = page.getByTestId('quote-change')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  await expect.poll(() => quotePriceText(quote)).toBe('$123.45')
  await expect(change).toHaveText('(+1.01%)')
  await expect(chart).toHaveAttribute('data-bars', '60')
  await chart.getByRole('button', { name: '일', exact: true }).click()
  await expect(chart).toHaveAttribute('data-interval', '1d')
  await expect(chart).toHaveAttribute('data-bars', '3')
  const plot = chart.locator('.candle-canvas')
  const close = chart.locator('.candle-legend b').last()
  await plot.press('Home')
  await expect(close).toHaveText('122.00')
  await plot.press('End')
  await expect(close).toHaveText('123.00')
  await expect.poll(() => quotePriceText(quote)).toBe('$123.45')
  await expect(change).toHaveText('(+1.01%)')
})

test('theme persists across navigation and KST is the chart time zone', async ({ page }) => {
  await page.goto('/settings')
  await page.locator('.theme-option:has(.theme-thumbnail.dark)').click()
  await page.reload()
  await expect(page.locator('.theme-option:has(.theme-thumbnail.dark)')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#settings-timezone')).toHaveText('한국 표준시 (KST)')
  await page.goto('/markets/apple')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.candle-legend time')).toHaveText('11. 18. 09:59')
})

test('removed screens are not found and the guest calendar opens by address', async ({ page }) => {
  for (const path of ['/macro', '/markets/category/stocks', '/markets/us-treasury-10y', '/markets/kr-cpi', '/markets/demo-us-cpi-yoy', '/markets/sp-500', '/markets/demo-sp500']) {
    await page.goto(path)
    await expect(page.getByText('페이지를 찾을 수 없습니다', { exact: true })).toBeVisible()
  }
  await page.goto('/calendar')
  await expect(page.getByRole('heading', { name: '로그인 후 이용하세요' })).toBeVisible()
  await expect(page.locator('.feature-login-preview')).toHaveAttribute('inert', '')
})

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`layout width ${width} across public and gated routes`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => localStorage.setItem('orne:theme', 'dark'))
    for (const path of ['/', '/markets/apple', '/calendar', '/settings']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('main')).toBeVisible()
      await noOverflow(page)
    }
  })
}

test('market cards preserve exact prices and identity during resize', async ({ page }) => {
  await page.goto('/')
  const card = page.getByRole('link', { name: '애플 상세 정보' })
  const price = card.getByRole('img', { name: '123.45', exact: true })
  for (const width of [320, 360, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(price).toBeVisible()
    const quote = requiredFixture(await price.boundingBox())
    const tile = requiredFixture(await card.boundingBox())
    expect(quote.x + quote.width).toBeLessThanOrEqual(tile.x + tile.width + 1)
    await noOverflow(page)
  }
})

test('home keeps the price notice and the footer opens the data sources page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  await expect(page.locator('.home-market-status')).toHaveText(/모든 가격은 추정가로, 실거래가와 다를 수 있어요\./)
  await page.getByRole('contentinfo').getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page).toHaveURL('/data-sources')
  await expect(page.getByRole('heading', { name: '데이터 출처와 가격 안내' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '주요 종목' })).toBeVisible()
})

test.describe(() => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('mobile market cards open a price chart and return to the market', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'NAVER 상세 정보' }).tap()
    await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('198,500원')
    await expect(page.getByRole('region', { name: '캔들 차트' }).locator('canvas').first()).toBeVisible()
    await page.getByRole('button', { name: '뒤로가기' }).tap()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('link', { name: 'NAVER 상세 정보' })).toBeVisible()
  })
})

test('malformed preferences and unknown asset URLs remain usable', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('orne:saved', '{bad json'); localStorage.setItem('orne:locale', 'invalid'); localStorage.setItem('orne:theme', 'invalid') })
  await page.goto('/markets/unknown')
  await expect(page.getByText('페이지를 찾을 수 없습니다', { exact: true })).toBeVisible()
  await page.locator('main a[href="/"]').click()
  await expect(page.getByRole('heading', { name: '국내주식' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
