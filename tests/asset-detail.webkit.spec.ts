import { requiredFixture } from './required-fixture'
import AxeBuilder from '@axe-core/playwright'
import { expect, marketFixtures, test } from './market-browser-fixture'
import { quotePriceText } from './quote-price'

test.use({ hasTouch: true })

test.beforeEach(async ({ page }) => { await marketFixtures(page) })

const markets = [
  { id: 'demo-aapl-usdc', name: '애플', pair: 'AAPL/USDT', price: '$123.45' },
  { id: 'demo-naver', name: 'NAVER', pair: 'NAVER/USDT', price: '198,500원' },
]

for (const storedLocale of ['ko', 'en']) for (const theme of ['light', 'dark']) {
  test(`reference detail fits exact prices at four widths in ${theme} with saved locale ${storedLocale}`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.addInitScript(({ storedLocale, theme }) => {
      localStorage.setItem('orne:locale', storedLocale)
      localStorage.setItem('orne:theme', theme)
    }, { storedLocale, theme })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    for (const market of markets) {
      await page.goto(`/markets/${market.id}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(market.name)
      await expect(page.locator('.detail-pair')).toContainText(market.pair)
      const price = page.getByTestId('quote-price')
      const chart = page.getByRole('region', { name: '캔들 차트' })
      await expect.poll(() => quotePriceText(price)).toBe(market.price)
      await expect(chart).toHaveAttribute('data-bars', '60')
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        await expect(page.getByRole('button', { name: '뒤로가기' })).toBeVisible({ visible: width <= 767 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        const bounds = requiredFixture((await price.boundingBox()))
        expect(bounds.x).toBeGreaterThanOrEqual(0)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(accessibility.violations.map(item => `${item.id}: ${item.nodes.map(node => node.target).join(', ')}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('detail price guide restores focus and mobile back returns to the originating list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('link', { name: '애플 상세 정보' }).tap()
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('$123.45')
  const trigger = page.getByRole('button', { name: '가격 안내', exact: true })
  await trigger.tap()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).toContainText('실제 거래가격과 다를 수 있어요.')
  await expect(guide.getByRole('link', { name: '데이터 출처와 가격 안내' })).toHaveAttribute('href', '/data-sources')
  const accessibility = await new AxeBuilder({ page }).include('.price-guide-popover').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(accessibility.violations.map(item => item.id)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(guide).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: '뒤로가기' }).tap()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: '애플 상세 정보' })).toBeVisible()
})

test('detail share preserves the canonical URL when clipboard access is missing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }))
  await page.goto('/markets/demo-naver?tracking=remove')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('198,500원')
  await page.getByRole('button', { name: '링크 복사', exact: true }).tap()
  await expect(page.getByRole('alert')).toContainText('주소를 직접 복사해 주세요.')
  await expect(page.getByRole('alert')).toContainText('/markets/demo-naver')
  await expect(page.getByRole('alert')).not.toContainText('tracking')
})

test('production share default shows only the link copy without loading social SDKs', async ({ page }) => {
  const social: string[] = []
  page.on('request', request => { if (/kakaocdn|\/assets\/social\//.test(request.url())) social.push(request.url()) })
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/markets/demo-naver')
    await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('198,500원')
    const copy = page.getByRole('button', { name: '링크 복사', exact: true })
    await expect(copy).toBeVisible()
    await expect(page.getByRole('button', { name: '카카오톡 공유' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '인스타그램 스토리 공유' })).toHaveCount(0)
    await expect(page.locator('.detail-share-actions > *')).toHaveCount(1)
  }
  expect(social).toEqual([])
})
