import { expect, marketFixtures, test } from './market-browser-fixture'

test('four Treasury maturities stay reachable from their category', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.locator('[data-home-section="treasury"]')).toHaveCount(0)
  await page.goto('/markets/category/treasury')
  const treasury = page.locator('[data-home-section="treasury"]')
  const ids = ['us-treasury-2y', 'us-treasury-5y', 'us-treasury-10y', 'us-treasury-30y']
  await expect(treasury.locator('.macro-tile')).toHaveCount(4)
  expect(await treasury.locator('a.macro-tile').evaluateAll(els => els.map(el => el.getAttribute('href')))).toEqual(ids.map(id => `/markets/${id}`))
  await treasury.locator('[href="/markets/us-treasury-5y"]').click()
  await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', 'us-treasury-5y')
  await page.goBack()
  await expect(treasury.locator('.macro-tile')).toHaveCount(4)
  for (const id of ['us-treasury-3m', 'us-treasury-6m', 'us-treasury-1y', 'us-treasury-20y']) {
    await page.goto(`/markets/${id}`)
    await expect(page.locator('.asset-detail')).toHaveCount(0)
    await expect(page.getByText('페이지를 찾을 수 없습니다', { exact: true })).toBeVisible()
  }
})
