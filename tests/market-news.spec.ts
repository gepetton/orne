import { expect, marketFixtures, test } from './market-browser-fixture'

test('disclosures show while the server has it, as plain text with safe links, and leaves when it closes', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install({ time: new Date('2026-12-25T03:00:00Z') })
  let open = false
  const line = { kind: 'disclosure', source: { id: 'dart' }, publisher: '언론사', publishedOn: '2026-12-25', seenAt: '2026-12-25T01:15:00Z' }
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: open }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => open ? route.fulfill({ json: { items: [
    { ...line, id: 'a', title: '<b>제목</b>', url: 'https://example.com/a', assetId: 'samsung-binance' },
    { ...line, id: 'b', title: '열 수 없는 주소', url: 'javascript:alert(1)' },
    { ...line, id: 'c', title: '어제 공시', url: 'https://example.com/c', publishedOn: '2026-12-24' },
  ] } }) : route.fulfill({ status: 503, json: { code: 'FEATURE_CLOSED' } }))
  await page.goto('/')
  const news = page.getByRole('complementary', { name: '뉴스' })
  await expect(page.locator('.market-board')).toBeVisible()
  await expect(news).toHaveCount(0)
  open = true
  await page.reload()
  const lines = news.getByRole('listitem')
  await expect(lines).toHaveCount(2)
  await expect(lines.first()).toContainText('<b>제목</b>')
  await expect(lines.first().locator('time')).toHaveText('10:15')
  await expect(lines.first().getByRole('link', { name: '삼성전자' })).toHaveAttribute('href', '/markets/demo-smsn-usdc')
  await expect(lines.last().locator('time')).toHaveText('12.24')
  await news.getByRole('button', { name: '속보' }).click()
  await expect(lines).toHaveCount(0)
  await expect(news).toContainText('아직 없어요')
  await news.getByRole('button', { name: '공시' }).click()
  await expect(lines).toHaveCount(2)
  for (const link of await news.locator('a[target="_blank"]').all()) {
    await expect(link).toHaveAttribute('href', /^https:/)
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }
  open = false
  await page.clock.fastForward(76_000)
  await expect(news).toHaveCount(0)
})
