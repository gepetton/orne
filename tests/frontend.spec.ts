import { requiredFixture } from './required-fixture'
import { expect, marketFixtures, test } from './market-browser-fixture'
import AxeBuilder from '@axe-core/playwright'
import { change24h, convertPrice, currencyUnit, formatChange, formatMarketPrice, marketCurrency, markets, priceDirection } from '../src/lib/market-data'
import { seriesFor } from '../src/lib/demo-series'
import { indicators, overviewChange, overviewChangeLabel, overviewPrice, preIpo } from '../src/lib/home-overview'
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

test('fixture arithmetic and chart ranges retain the native unit and actual history', () => {
  expect(formatChange({ ...markets[0], price: markets[0].prev24h }, 'ko')).toBe('0.00%')
  expect(priceDirection(0)).toBe('flat')
  for (const market of markets.slice(0, 4)) {
    expect(change24h(market)).toBe({ SMSN: 2.34, NVDA: 1.28, BTC: -.42, GOLD: .63 }[market.symbol])
    expect(market.quote).toBe('USDC')
    for (const [period, expected] of [['1H', 13], ['24H', 289], ['1W', 8], ['1M', 31], ['1Y', 366]] as const) {
      const points = seriesFor(market.id, period)
      expect(points).toHaveLength(expected)
      expect(points.at(-1)?.value).toBe(market.price)
    }
  }
})

test('instrument currencies convert sample prices without changing native fixtures', () => {
  const [smsn, nvda, btc, gold] = markets
  expect(markets.slice(0, 4).map(marketCurrency)).toEqual(['KRW', 'USD', 'USD', 'USD'])
  expect(smsn.price).toBe('1248.60')
  expect(convertPrice(smsn, smsn.price)).toBe('1716825')
  expect(convertPrice(nvda, nvda.price)).toBe('182.36352')
  for (const locale of ['en', 'ko'] as const) {
    expect(formatMarketPrice(smsn, smsn.price, locale)).toBe('1,716,825')
    expect(formatMarketPrice(smsn, smsn.high24h, locale)).toBe('1,738,275')
    expect(formatMarketPrice(smsn, smsn.low24h, locale)).toBe('1,675,850')
    expect(formatMarketPrice(nvda, nvda.price, locale)).toBe('182.36')
    expect(formatMarketPrice(btc, btc.price, locale)).toBe('64,267.14')
    expect(formatMarketPrice(gold, gold.price, locale)).toBe('2,480.00')
    expect(currencyUnit('USD', locale)).toBe('USD')
  }
  expect(formatMarketPrice(smsn, seriesFor(smsn.id, '1Y')[0].value, 'en')).toBe('1,356,286')
  expect(change24h(smsn)).toBe(2.34)
})

test('macro arithmetic distinguishes yield basis points, oil returns and native USDT conversion', () => {
  const treasury = requiredFixture(indicators.find(item => item.id === 'us-treasury-10y'))
  expect(overviewChange(treasury)).toBe(-4)
  expect(overviewChangeLabel(treasury, 'ko')).toBe('−4 bp')
  expect(overviewChangeLabel({ ...treasury, value: '4.10', previous: '4.00' }, 'en')).toBe('+10 bp')
  expect(overviewChangeLabel({ ...treasury, value: '4.105', previous: '4.10' }, 'en')).toBe('+0.50 bp')
  expect(overviewChangeLabel({ ...treasury, previous: treasury.value }, 'en')).toBe('0 bp')
  expect(overviewChangeLabel(indicators[0], 'en')).toBe('+2.08%')
  expect(preIpo[0].value).toBe('620.00')
  expect(overviewPrice(preIpo[0], 'ko')).toBe('620.12')
  expect(overviewChangeLabel(preIpo[0], 'en')).toBe('+3.33%')
  for (const item of [...indicators, ...preIpo]) {
    expect(item.history[0]).toBe(Number(item.previous))
    expect(item.history.at(-1)).toBe(Number(item.value))
  }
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
    await page.goto('/markets/demo-aapl-usdc')
    await expect(page.getByRole('region', { name: '캔들 차트' }).locator('canvas').first()).toBeVisible()
    await noOverflow(page)
    expect(errors).toEqual([])
  })
}

test('chart period and keyboard inspection leave the live quote unchanged', async ({ page }) => {
  await page.goto('/markets/demo-aapl-usdc')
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

test('unavailable observation details show a status and an empty chart', async ({ page }) => {
  const unavailable = { status: 'unavailable', reasons: ['SOURCE_POLICY_UNRESOLVED'], attribution: '', sourceUrl: '', sourceNotices: [] }
  await page.route('**/macro/snapshot?seriesId=us-pce-yoy', route => route.fulfill({ json: { items: [{
    ...unavailable, seriesId: 'us-pce-yoy', unit: 'percent', frequency: 'monthly', latest: null, previous: null, changeStatus: 'unavailable',
  }] } }))
  await page.route('**/macro/series/us-pce-yoy/observations?**', route => route.fulfill({ json: {
    ...unavailable, items: [], nextBefore: null,
  } }))
  await page.goto('/markets/demo-us-pce-yoy')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '가격 제공 준비 중' })).toBeVisible()
  await expect(page.getByTestId('quote-price')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '관측값 차트' })).toHaveAttribute('data-points', '0')
})

test('theme persists across navigation and KST is the chart time zone', async ({ page }) => {
  await page.goto('/settings')
  await page.locator('.theme-option:has(.theme-thumbnail.dark)').click()
  await page.reload()
  await expect(page.locator('.theme-option:has(.theme-thumbnail.dark)')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#settings-timezone')).toHaveText('한국 표준시 (KST)')
  await page.goto('/markets/demo-aapl-usdc')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.candle-legend time')).toHaveText('11. 18. 09:59')
})

test('macro and guest calendar navigate alongside the price guide', async ({ page }) => {
  await page.goto('/macro')
  await expect(page.getByRole('heading', { name: '매크로 한눈에' })).toBeVisible()
  await page.goto('/calendar')
  await expect(page.getByRole('heading', { name: '로그인 후 이용하세요' })).toBeVisible()
  await expect(page.locator('.feature-login-preview')).toHaveAttribute('inert', '')
  await page.goto('/markets/demo-aapl-usdc')
  const trigger = page.getByRole('button', { name: '가격 안내' })
  await trigger.click()
  await expect(page.getByRole('dialog', { name: '추정가 안내' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`layout width ${width} across public and gated routes`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => localStorage.setItem('orne:theme', 'dark'))
    for (const path of ['/', '/markets/demo-aapl-usdc', '/markets/category/indicators', '/markets/category/pre-ipo', '/markets/category/stocks', '/markets/category/other-assets', '/markets/category/oil', '/markets/category/treasury', '/markets/category/indices', '/markets/category/inflation', '/markets/category/rates-commodities', '/macro', '/calendar', '/settings']) {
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

test('home price guide opens the detailed data sources page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  await page.getByRole('button', { name: '가격 안내' }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).toContainText('실제 거래가격과 다를 수 있어요.')
  await guide.getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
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

test('separate indicator and pre-IPO routes keep live prices and provenance', async ({ page }) => {
  await page.goto('/markets/category/pre-ipo')
  const openai = page.locator('main a[href="/markets/openai-pre-ipo"]')
  await expect(openai).toBeVisible()
  await openai.click()
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('$123.45')
  await page.getByRole('button', { name: '가격 안내' }).click()
  await page.getByRole('dialog').getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('heading', { name: /가격 기준/ })).toBeVisible()
  await page.goto('/markets/category/indicators')
  await expect(page.locator('main a[href="/markets/wti-spot"]')).toBeVisible()
})

test('malformed preferences and unknown asset URLs remain usable', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('orne:saved', '{bad json'); localStorage.setItem('orne:locale', 'invalid'); localStorage.setItem('orne:theme', 'invalid') })
  await page.goto('/markets/unknown')
  await expect(page.getByText('페이지를 찾을 수 없습니다', { exact: true })).toBeVisible()
  await page.locator('main a[href="/"]').click()
  await expect(page.getByRole('heading', { name: '국내주식' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
