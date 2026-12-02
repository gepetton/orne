import { expect, test } from '@playwright/test'

test('market keeps four Treasury maturities and four economic summary cards', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('orne:locale', 'ko')
    sessionStorage.setItem('orne:expanded-indicators', JSON.stringify(['treasury']))
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/markets')
  const treasury = page.locator('[data-home-section="treasury"]')
  const ids = ['us-treasury-2y', 'us-treasury-5y', 'us-treasury-10y', 'us-treasury-30y']
  await expect(treasury.locator('.market-featured-item')).toHaveCount(4)
  expect(await treasury.locator('.market-featured-item').evaluateAll(els => els.map(el => el.getAttribute('href')))).toEqual(ids.map(id => `/markets/${id}`))
  await expect(treasury.locator('button')).toHaveCount(0)
  await expect(page.locator('.market-economic-card')).toHaveCount(4)
  await expect(page.locator('.market-economic-summary .macro-tile')).toHaveCount(5)
  await expect(page.locator('.market-economic-card').first().locator('.macro-tile')).toHaveCount(2)
  await expect(page.locator('.home-indicator-sections > section')).toHaveCount(2)
  await treasury.locator('[href="/markets/us-treasury-5y"]').click()
  await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', 'us-treasury-5y')
  await page.goBack()
  await expect(treasury.locator('.market-featured-item')).toHaveCount(4)
  await expect(treasury.locator('button')).toHaveCount(0)
  await page.goto('/markets/category/treasury')
  await expect(page.locator('.macro-tile')).toHaveCount(4)
  for (const id of ['us-treasury-3m', 'us-treasury-6m', 'us-treasury-1y', 'us-treasury-20y']) {
    await page.goto(`/markets/${id}`)
    await expect(page.locator('.asset-detail')).toHaveCount(0)
    await expect(page.getByText('페이지를 찾을 수 없습니다', { exact: true })).toBeVisible()
  }
})
