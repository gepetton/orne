import { requiredFixture } from './required-fixture'
import { expect, marketFixtures, test } from './market-browser-fixture'
import AxeBuilder from '@axe-core/playwright'
import { assetAbsoluteChange, assetChangeLabel, assetPair, assetUnit, assetValue, detailAssets, marketPageAssets } from '../src/lib/detail-assets'
import { assetSeries } from '../src/lib/demo-series'
import { quotePriceText } from './quote-price'

const expandedAssets = detailAssets.filter(asset => !asset.market)
test.use({ hasTouch: true })

test('added mock assets keep candidate units, precision and release change units', () => {
  const byId = (id: string) => requiredFixture(detailAssets.find(asset => asset.id === id))
  const candidate = byId('demo-sk-hynix')
  expect(assetPair(candidate)).toBe('000660')
  expect(candidate.market?.source).toBeNull()
  expect(assetValue(candidate, candidate.price, 'ko')).toBe('189,500')
  expect(assetValue(candidate, candidate.price, 'en')).toBe('189,500')
  const spaceX = byId('demo-spacex-candidate')
  expect(spaceX.overview?.candidate).toBe(false)
  expect(assetPair(spaceX)).toBe('SPCX')
  expect(assetValue(byId('demo-xrp-usdc'), '0.5842', 'en')).toBe('0.5841')
  expect(assetChangeLabel(byId('demo-us-unemployment'), 'ko')).toBe('−0.10 %p')
  expect(assetChangeLabel(byId('demo-us-sofr'), 'en')).toBe('−1 bp')
  for (const asset of detailAssets) {
    const points = assetSeries(asset)
    expect(points.length).toBeGreaterThan(1)
    expect(Number(requiredFixture(points.at(-1)).value)).toBe(Number(asset.price))
  }
})

test('expanded asset math preserves USDT conversion, oil units, bp and percentage points', () => {
  const byId = (id: string) => requiredFixture(detailAssets.find(asset => asset.id === id))
  const openai = byId('openai-pre-ipo'), wti = byId('wti-spot'), treasury = byId('us-treasury-10y')
  expect(assetPair(openai)).toBe('OPENAI/USDT')
  expect(assetValue(openai, openai.price, 'ko')).toBe('620.12')
  expect(assetAbsoluteChange(openai, 'ko')).toBe('+20.00')
  expect(assetUnit(wti, 'ko')).toBe('USD/bbl')
  expect(assetAbsoluteChange(wti, 'ko')).toBe('+1.60')
  expect(assetChangeLabel(wti, 'ko')).toBe('+2.08%')
  expect(assetChangeLabel(treasury, 'ko')).toBe('−4 bp')
  expect(assetChangeLabel(byId('demo-us-cpi-yoy'), 'ko')).toBe('−0.20 %p')
  expect(assetChangeLabel(byId('demo-us-cpi-yoy'), 'en')).toBe('−0.20 pp')
  expect(assetChangeLabel(byId('demo-bok-policy'), 'ko')).toBe('−25 bp')
  expect(assetChangeLabel(byId('us-treasury-30y'), 'ko')).toBe('+3 bp')
  for (const asset of expandedAssets) {
    const history = assetSeries(asset)
    expect(history.every(point => point.time === undefined)).toBe(true)
    expect(Number(requiredFixture(history.at(-1)).value)).toBe(Number(asset.price))
  }
})

test.beforeEach(async ({ page }) => { await marketFixtures(page) })

const liveDetails = marketPageAssets.filter(asset => !('currency' in asset) || !!asset.overview && asset.overview.kind !== 'yield')

for (const theme of ['light', 'dark']) for (const storedLocale of ['ko', 'en']) {
  test(`added tradable details fit mobile and desktop in ${theme} with saved locale ${storedLocale}`, async ({ context }) => {
    test.setTimeout(150_000)
    await context.addInitScript(({ theme, storedLocale }) => {
      localStorage.setItem('orne:theme', theme)
      localStorage.setItem('orne:locale', storedLocale)
    }, { theme, storedLocale })
    const errors: string[] = []
    // Open each detail in a fresh page. Navigating one page lets the previous detail's reconnect
    // timer start a request before the next document commits, which WebKit reports as a page error.
    let page = await context.newPage()
    const openDetail = async (path: string, options?: Parameters<typeof page.goto>[1]) => {
      const viewport = page.viewportSize()
      await page.close()
      page = await context.newPage()
      if (viewport) await page.setViewportSize(viewport)
      page.on('pageerror', error => errors.push(error.message))
      await marketFixtures(page)
      await page.goto(path, options)
    }
    expect(liveDetails.length).toBeGreaterThan(10)
    for (const asset of liveDetails) {
      await openDetail(`/markets/${asset.id}`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(asset.name.ko)
      await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', asset.id)
      const price = page.getByTestId('quote-price')
      const expectedPrice = asset.id === 'kodex-200' ? '183,456원'
        : asset.category === 'koreanStocks' ? '123원'
        : asset.id === 'copper-spot' ? '$123.450'
        : '$123.45'
      await expect.poll(() => quotePriceText(price)).toBe(expectedPrice)
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        // The rolling number keeps hidden slack around its digits, so compare the drawn boxes, not scrollWidth.
        expect(await price.evaluate(node => {
          const box = node.getBoundingClientRect()
          const drawn = [...node.querySelectorAll('*')].map(child => child.getBoundingClientRect()).filter(rect => rect.width > 0)
          return box.right <= document.documentElement.clientWidth + 1 && drawn.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1)
        }), `${asset.id} ${width}px`).toBe(true)
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await openDetail('/markets/us-treasury-10y')
    await expect(page.getByRole('region', { name: '관측값 차트' })).toBeVisible()
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(results.violations.map(item => `${item.id}: ${item.nodes.map(node => node.target).join(', ')}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('market cards keep their detail URLs through reload and browser history', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  for (const id of ['wti-spot', 'openai-pre-ipo', 'demo-spacex-candidate', 'demo-xrp-usdc']) {
    const card = page.locator(`[data-market-card="${id}"]`)
    await expect(card).toHaveAttribute('href', `/markets/${id}`)
    await card.tap()
    await expect(page).toHaveURL(`/markets/${id}`)
    await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', id)
    await page.reload()
    await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', id)
    if (id === 'demo-spacex-candidate') await expect(page.locator('.detail-pair')).toContainText('SPCX/USDT')
    await page.goBack()
    await expect(page).toHaveURL('/')
    await expect(card).toBeVisible()
  }
})
