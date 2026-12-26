import { expect, test } from '@playwright/test'

test('a blocked page module reloads once and the shell can navigate away', async ({ page }) => {
  let documents = 0
  let failures = 0
  await page.route('**/practice', route => {
    if (route.request().isNavigationRequest() && ++documents > 2) {
      return route.fulfill({ contentType: 'text/plain', body: 'Unexpected reload' })
    }
    return route.continue()
  })
  await page.route(/\/PersonalTradingPage(?:\.tsx|-[^/]+\.js)(?:\?.*)?$/, route => {
    failures++
    return route.abort()
  })
  await page.goto('/practice', { waitUntil: 'commit' })
  const fallback = page.getByRole('main').getByRole('alert')
  await expect.poll(() => documents).toBe(2)
  await expect(fallback.getByRole('button', { name: '다시 시도' })).toBeVisible()
  expect(failures).toBe(2)
  await page.getByRole('navigation', { name: '서비스 메뉴' }).getByRole('link', { name: '마켓' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: '실시간 마켓', exact: true })).toBeAttached()
  await expect(page.locator('[data-market-card]').first()).toBeVisible()
  expect(documents).toBe(2)
})

test('a recovered page module clears its reload record for the next deployment', async ({ page }) => {
  let documents = 0
  let blocked = true
  let failures = 0
  await page.route('**/practice', route => {
    if (route.request().isNavigationRequest() && ++documents > 4) {
      return route.fulfill({ contentType: 'text/plain', body: 'Unexpected reload' })
    }
    return route.continue()
  })
  await page.route(/\/PersonalTradingPage(?:\.tsx|-[^/]+\.js)(?:\?.*)?$/, route => {
    if (!blocked) return route.continue()
    failures++
    blocked = false
    return route.abort()
  })
  await page.goto('/practice', { waitUntil: 'commit' })
  await expect.poll(() => documents).toBe(2)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('orne:chunk-reload'))).toBeNull()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  expect(failures).toBe(1)

  // A later deployment removes the chunk again: the tab reloads once more, then shows the fallback.
  await page.unroute(/\/PersonalTradingPage(?:\.tsx|-[^/]+\.js)(?:\?.*)?$/)
  await page.route(/\/PersonalTradingPage(?:\.tsx|-[^/]+\.js)(?:\?.*)?$/, route => {
    failures++
    return route.abort()
  })
  await page.reload({ waitUntil: 'commit' })
  await expect.poll(() => documents).toBe(4)
  await expect(page.getByRole('main').getByRole('alert').getByRole('button', { name: '다시 시도' })).toBeVisible()
  expect(failures).toBe(3)
  expect(documents).toBe(4)
})
