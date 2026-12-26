import { expect, marketFixtures, test } from './market-browser-fixture'
import { marketPageAssets } from '../src/lib/detail-assets'
import { quotePriceText } from './quote-price'
import { marketPath } from '../src/lib/site/page-paths'

test.use({ hasTouch: true })

test.beforeEach(async ({ page }) => { await marketFixtures(page) })

const liveDetails = marketPageAssets.filter(asset => !('currency' in asset) || !!asset.overview)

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
    expect(errors).toEqual([])
  })
}

test('market cards keep their detail URLs through reload and browser history', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  for (const id of ['wti-spot', 'openai-pre-ipo', 'demo-spacex-candidate', 'demo-xrp-usdc']) {
    const card = page.locator(`[data-market-card="${id}"]`)
    await expect(card).toHaveAttribute('href', marketPath(id))
    await card.tap()
    await expect(page).toHaveURL(marketPath(id))
    await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', id)
    await page.reload()
    await expect(page.locator('.asset-detail')).toHaveAttribute('data-market', id)
    if (id === 'demo-spacex-candidate') await expect(page.locator('.detail-pair')).toContainText('SPCX/USDT')
    await page.goBack()
    await expect(page).toHaveURL('/')
    await expect(card).toBeVisible()
  }
})
