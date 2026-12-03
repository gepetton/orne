import { requiredFixture } from './required-fixture'
import type { Page } from '@playwright/test'
import { expect, test } from './market-browser-fixture'
const API = 'https://api.orne.test/api/v1'
const source = { status: 'available', reasons: [], attribution: 'Official observation source', sourceUrl: 'https://example.org/source', sourceNotices: ['Daily observations, not executable prices.'] }
const observation = (periodStart: string, value: string | null) => ({ periodStart, periodEnd: periodStart, value, valueStatus: value === null ? 'missing' : 'available', publishedAt: null, retrievedAt: '2026-11-05T02:00:00Z' })
async function sources(page: Page) {
  const paths: string[] = []
  let historyFailure = false
  await page.route(`${API}/**`, route => {
    const url = new URL(route.request().url()); paths.push(url.pathname + url.search)
    const blocked = url.pathname.includes('us-pce') || url.searchParams.get('seriesId') === 'us-pce-yoy'
    if (url.pathname.endsWith('/observations')) {
      if (historyFailure) return route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } })
      const cpi = url.pathname.includes('/us-cpi-yoy/')
      const older = url.searchParams.has('before')
      return route.fulfill({ json: { ...source, status: blocked ? 'unavailable' : 'available', items: blocked ? [] : older ? [observation('2026-09-01', '4.60'), observation('2025-11-01', '4.20')] : [observation('2026-11-04', cpi ? '3.70' : '4.90'), observation('2026-10-01', cpi ? '3.36' : '4.70'), observation('2026-09-01', cpi ? null : '4.60')], nextBefore: blocked || older ? null : '2026-09-01' } })
    }
    if (url.pathname.endsWith('/macro/snapshot')) {
      const id = requiredFixture(url.searchParams.get('seriesId'))
      const cpi = id === 'us-cpi-yoy'
      return route.fulfill({ json: { items: [{ ...source, seriesId: id, unit: 'percent', frequency: cpi ? 'monthly' : 'daily', latest: blocked ? null : observation('2026-11-04', cpi ? '3.70' : '4.90'), previous: blocked ? null : observation('2026-11-03', cpi ? '3.36' : '4.95'), absoluteChange: blocked ? null : cpi ? '0.34' : '-0.05', basisPointChange: blocked ? null : '-5', percentChange: null, changeStatus: blocked ? 'unavailable' : 'available', changeNotice: 'Previous stored observation', status: blocked ? 'unavailable' : 'available', reasons: blocked ? ['SOURCE_POLICY_UNRESOLVED'] : [] }] } })
    }
    if (url.pathname.endsWith('/fx/reference-rates')) return route.fulfill({ json: { items: [{ ...source, id: 'jpy100-krw', baseCurrency: 'JPY', quoteCurrency: 'KRW', baseAmount: 100, latest: observation('2026-11-04', '938.24'), previous: observation('2026-11-02', '931.20'), absoluteChange: '7.04', percentChange: '0.76' }] } })
    return route.fulfill({ json: {} })
  })
  return { paths, fail: (value: boolean) => { historyFailure = value } }
}

test('Treasury category and detail use actual observation values, bp and keyboard inspection', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await sources(page)
  for (const maturity of [2, 5, 10, 30]) {
    const id = `us-treasury-${maturity}y`
    await page.goto('/markets/category/treasury')
    await expect(page.locator(`[data-live-quote="${id}"]`)).toContainText('-5.00 bp')
    await page.locator(`a[href="/markets/${id}"]`).click()
    const chart = page.getByRole('region', { name: '관측값 차트', exact: true })
    await expect(chart).toHaveAttribute('data-points', '3')
    await expect(page.getByTestId('quote-price')).toContainText('4.90 %')
    await expect(page.getByTestId('quote-change')).toHaveText('-5.00 bp')
    await chart.getByRole('group', { name: /^관측값 추이/ }).focus()
    await page.keyboard.press('Home')
    await expect(chart.getByTestId('yield-chart-value')).toHaveText('4.60 %')
    await expect(page.getByTestId('quote-price')).toContainText('4.90 %')
    await page.keyboard.press('End')
    await expect(chart.getByTestId('yield-chart-value')).toHaveText('4.90 %')
    await expect(page.getByRole('combobox', { name: '봉 주기' })).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test('observation ranges, deduplicated history paging, fullscreen and theme', async ({ page }) => {
  const { paths } = await sources(page)
  await page.goto('/markets/us-treasury-10y')
  const chart = page.getByRole('region', { name: '관측값 차트', exact: true })
  await expect(chart).toHaveAttribute('data-points', '3')
  for (const [label, range, count] of [['1개월', '1M', 1], ['3개월', '3M', 3], ['6개월', '6M', 3], ['1년', '1Y', 3], ['불러온 전체', 'ALL', 3]] as const) {
    await chart.getByRole('button', { name: label, exact: true }).click()
    await expect(chart).toHaveAttribute('data-range', range)
    await expect(chart).toHaveAttribute('data-points', String(count))
  }
  await chart.getByRole('button', { name: '이전 관측값 더 보기' }).click()
  await expect(chart).toHaveAttribute('data-points', '4')
  expect(paths.some(path => path.includes('before=2026-09-01'))).toBe(true)
  await chart.getByRole('button', { name: '차트 확대', exact: true }).click()
  await expect(chart).toHaveClass(/is-expanded/)
  await chart.getByRole('button', { name: '차트 축소', exact: true }).click()
  await expect(chart).not.toHaveClass(/is-expanded/)
  await page.evaluate(() => localStorage.setItem('orne:theme', 'dark')); await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(chart).toHaveCSS('background-color', 'rgb(23, 25, 29)')
  await expect(chart.locator('canvas').first()).toBeVisible()
})

test('CPI uses neutral percentage points, blocked PCE never substitutes sample values', async ({ page }) => {
  await sources(page); await page.goto('/markets/demo-us-cpi-yoy')
  await expect(page.getByTestId('quote-price')).toContainText('3.70 % YoY')
  await expect(page.getByTestId('quote-change')).toHaveText('+0.34 %p')
  await expect(page.locator('.detail-change-row')).toHaveClass(/text-muted/)
  await expect(page.getByText('월별 관측값', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: '관측값 차트' })).toHaveAttribute('data-points', '2')
  await expect(page.getByTestId('yield-chart-value')).toHaveText('3.70 % YoY')
  await page.goto('/markets/demo-us-pce-yoy')
  await expect(page.getByRole('status').and(page.locator('[data-quote-skeleton="unavailable"]'))).toHaveText('가격 제공 준비 중')
  await expect(page.getByTestId('quote-price')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '관측값 차트' })).toHaveAttribute('data-points', '0')
  await expect(page.getByText('제공되는 관측 이력이 없습니다.')).toBeVisible()
})

test('JPY summary is per 100 yen and macro details can retry history', async ({ page }) => {
  const fixtures = await sources(page); fixtures.fail(true)
  await page.goto('/markets/category/rates-commodities')
  const jpy = page.locator('[data-live-quote="demo-jpy-krw"]')
  await expect(jpy.getByRole('img', { name: '938.24', exact: true })).toBeVisible()
  await expect(jpy.locator('small')).toHaveText('KRW/100JPY')
  await expect(jpy.locator('.market-featured-change')).toContainText('+0.76%')
  await page.goto('/markets/demo-us-cpi-yoy')
  await expect(page.getByRole('alert')).toHaveText('관측 이력을 불러오지 못했습니다.')
  fixtures.fail(false); await page.getByRole('button', { name: '이력 다시 불러오기' }).click()
  const chart = page.getByRole('region', { name: '관측값 차트' })
  await expect(chart).toHaveAttribute('data-points', '2')
  await expect(chart.getByTestId('yield-chart-value')).toHaveText('3.70 % YoY')
  await expect(chart.locator('time')).toContainText('2026. 11. 04.')
  await expect(page.getByText('Daily observations, not executable prices.')).toBeVisible()
})
