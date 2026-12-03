import { requiredFixture } from './required-fixture'
import { expect, marketFixtures, test } from './market-browser-fixture'

test.beforeEach(async ({ page }) => { await marketFixtures(page) })

for (const storedLocale of ['ko', 'en']) {
  test(`long market prices fit at 320px, 390px and 1440px with saved locale ${storedLocale}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('orne:locale', value), storedLocale)
    await page.route('**/reference-price?**', route => {
      const url = new URL(route.request().url())
      const currency = url.searchParams.get('currency')
      return route.fulfill({ json: {
        status: 'single_market', reasons: [], currency, value: '123456.78',
        asOf: new Date(Date.now() - 120_000).toISOString(), changeBasis: { kind: 'utc_day_estimate' }, change: { absolute: '123.45', percent: '12.34' },
      } })
    })
    await page.goto('/')
    const card = page.getByRole('link', { name: '애플 상세 정보' })
    const quote = card.getByRole('img', { name: '123,456.78', exact: true })
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(quote).toBeVisible()
      await expect(card).toContainText('+12.34%')
      const priceBounds = requiredFixture((await quote.boundingBox()))
      const changeBounds = requiredFixture((await card.locator('.market-featured-change').boundingBox()))
      expect(priceBounds.x + priceBounds.width).toBeLessThanOrEqual(changeBounds.x + 1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  })
}
