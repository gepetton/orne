import { expect, marketFixtures, test } from './market-browser-fixture'
import { quotePriceText } from './quote-price'

test.use({ hasTouch: true })
test.beforeEach(async ({ page }) => { await marketFixtures(page) })

test('home navigation reaches trading, Arena and policy pages at mobile and desktop widths', async ({ page }) => {
  test.setTimeout(60_000)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const menu = page.getByRole('navigation', { name: '서비스 메뉴' })
    await expect(menu.getByRole('link', { name: '마켓', exact: true })).toHaveAttribute('aria-current', 'page')
    const practice = menu.getByRole('link', { name: '모의매매', exact: true })
    await practice.tap()
    // Practice and the Arena main open to guests (12/23); only trading asks for login.
    await expect(page).toHaveURL('/practice')
    await expect(page.getByRole('region', { name: '개인 모의매매 거래 화면' })).toBeVisible()
    await expect(page.getByRole('link', { name: /^로그인/ }).first()).toBeVisible()
    await expect(page.locator('.feature-login-gate')).toHaveCount(0)
    await menu.getByRole('link', { name: '오르네 Arena', exact: true }).tap()
    await expect(page).toHaveURL('/arena')
    await expect(page.locator('.app-main h1, main h1').first()).toBeVisible()
    await expect(page.locator('.feature-login-gate')).toHaveCount(0)
    await menu.getByRole('link', { name: '마켓', exact: true }).tap()
    await expect(page).toHaveURL('/')
    // The footer moves down once the market is drawn.
    await expect(page.locator('[data-market-card]').first()).toBeVisible()
    await page.getByRole('contentinfo').getByRole('link', { name: '개인정보 처리방침' }).tap()
    await expect(page).toHaveURL('/privacy')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('mobile navigation, chart and local fonts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/markets/apple')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('$123.45')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  await expect(chart).toHaveAttribute('data-bars', '60')
  const plot = chart.locator('.candle-canvas')
  await plot.press('Home')
  await expect(chart.locator('.candle-legend b').last()).toHaveText('122.00')
  await plot.press('End')
  await expect(chart.locator('.candle-legend b').last()).toHaveText('123.00')
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => [...document.fonts].some(font => font.family === 'Pretendard' && font.status === 'loaded'))).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('home reference cards keep prices readable and return to the selected market list after touch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const card = page.getByRole('link', { name: 'NAVER 상세 정보' })
  await expect(card.getByRole('img', { name: '198,500', exact: true })).toBeVisible()
  await card.tap()
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('198,500원')
  await page.getByRole('button', { name: '뒤로가기' }).tap()
  await expect(page).toHaveURL('/')
  await expect(card).toBeVisible()
})
