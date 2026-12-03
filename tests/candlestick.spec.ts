import { requiredFixture } from './required-fixture'
import { expect, marketFixtures, test } from './market-browser-fixture'
import { detailAssets } from '../src/lib/detail-assets'
import { demoCandles } from '../src/lib/demo-candles'
import { seriesFor } from '../src/lib/demo-series'
import { exponentialAverage, macdValues, relativeStrength } from '../src/lib/chart-indicators'
import { futuresSide } from '../src/lib/arena/futures'
import { aggregateCandles, movingAverage } from '../src/lib/candle-data'

test('OHLC aggregation preserves extrema, missing volume and averages', () => {
  const bars = [{ time: 0, open: 10, high: 14, low: 8, close: 12, volume: 20 }, { time: 60, open: 12, high: 16, low: 11, close: 15, volume: 30 }, { time: 300, open: 15, high: 17, low: 14, close: 16 }]
  expect(aggregateCandles(bars, '5m')).toEqual([{ time: 0, open: 10, high: 16, low: 8, close: 15, volume: 50 }, bars[2]])
  expect(aggregateCandles(bars, '1d')[0].volume).toBeUndefined()
  expect(movingAverage(bars, 2)).toEqual([{ time: 60, value: 13.5 }, { time: 300, value: 15.5 }])
})
test('absent history, direction and undefined indicator windows stay absent', () => {
  const bar = { time: 60, open: 1, high: 1, low: 1, close: 1 }
  expect(seriesFor('unknown-market', '24H')).toEqual([])
  expect(futuresSide(undefined)).toBe('—')
  expect(movingAverage([bar], 0)).toEqual([])
  expect(relativeStrength([bar, bar], 0)).toEqual([])
  expect(exponentialAverage([], 0)).toEqual([])
  expect(macdValues([bar], 2, 1, 1)).toEqual({ line: [], signal: [], histogram: [] })
})

test('synthetic fixtures preserve OHLC, currency input and last quote', () => {
  for (const id of ['demo-smsn-usdc', 'demo-sk-hynix', 'demo-soxl-usd', 'demo-koru-usd', 'demo-usd-krw']) {
    const asset = requiredFixture(detailAssets.find(item => item.id === id))
    const fixture = demoCandles(asset)
    expect(fixture).toEqual(demoCandles(asset))
    for (const bars of [fixture.minute, fixture.daily]) {
      expect(requiredFixture(bars.at(-1)).close).toBe(Number(asset.price))
      const invalid = bars.filter((bar, i) => bar.high < Math.max(bar.open, bar.close) || bar.low > Math.min(bar.open, bar.close) || bar.low <= 0 || (i > 0 && bar.time <= bars[i - 1].time))
      expect(invalid).toEqual([])
    }
  }
})
test('candle controls, keyboard, expansion, mobile and macro separation', async ({ page }) => {
  test.setTimeout(60_000)
  await marketFixtures(page)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.goto('/markets/demo-aapl-usdc')
  const chart = page.getByRole('region', { name: '캔들 차트', exact: true })
  await expect(chart.locator('canvas').first()).toBeVisible()
  await expect(chart).toHaveAttribute('data-volume', 'true')
  await expect(page.getByRole('combobox', { name: '봉 주기' }).locator('option:not([hidden])')).toHaveText(['1분', '3분', '5분', '10분', '15분', '30분', '60분', '120분', '240분'])
  await expect(page.locator('.candle-interval option[value="120m"]')).toBeDisabled()
  for (const minutes of [1, 3, 5, 10, 15, 30, 60, 240]) {
    await page.getByRole('combobox', { name: '봉 주기' }).selectOption(`${minutes}m`)
    await expect(chart).toHaveAttribute('data-interval', `${minutes}m`)
  }
  for (const [label, value] of [['주', '1w'], ['년', '1y']]) {
    await page.getByRole('group', { name: '봉 주기 선택' }).getByRole('button', { name: label, exact: true }).click()
    await expect(chart).toHaveAttribute('data-interval', value)
    await expect(page.getByRole('combobox', { name: '봉 주기' })).toHaveValue('')
  }

  await page.getByRole('combobox', { name: '봉 주기' }).selectOption('5m')
  await expect(chart).toHaveAttribute('data-interval', '5m')
  await page.getByRole('group', { name: '봉 주기 선택', exact: true }).getByRole('button', { name: '일', exact: true }).click()
  await expect(chart).toHaveAttribute('data-interval', '1d')
  await expect(chart).toHaveAttribute('data-bars', '3')
  await page.locator('.candle-indicator-settings summary').click()
  await page.getByRole('switch', { name: 'EMA', exact: true }).check()
  await expect(page.getByRole('switch', { name: 'EMA', exact: true })).toBeChecked()
  await page.keyboard.press('Escape')
  const canvas = page.locator('.candle-canvas')
  const close = chart.locator('.candle-legend b').last()
  await canvas.focus()
  await page.keyboard.press('Home')
  await expect(close).toHaveText('122.00')
  await page.keyboard.press('End')
  await expect(close).toHaveText('123.00')
  await page.getByRole('button', { name: '차트 확대', exact: true }).click()
  await expect(chart).toHaveClass(/is-expanded/)
  await page.getByRole('button', { name: '차트 축소', exact: true }).click()
  await expect(chart).not.toHaveClass(/is-expanded/)
  await page.goto('/settings')
  await page.locator('.theme-option:has(.theme-thumbnail.dark)').click()
  await page.goto('/markets/demo-aapl-usdc')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(chart.locator('canvas').first()).toBeVisible()
  await page.getByRole('group', { name: '봉 주기 선택', exact: true }).getByRole('button', { name: '월', exact: true }).click()
  await expect(chart).toHaveAttribute('data-interval', '1M')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goto('/markets/demo-usd-krw')
  await expect(page).toHaveURL('/')
  await expect(page.locator('.candle-chart')).toHaveCount(0)
  await page.goto('/markets/demo-us-cpi-yoy')
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.getByRole('region', { name: '캔들 차트' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '관측값 차트' })).toBeVisible()
  expect(errors).toEqual([])
})
