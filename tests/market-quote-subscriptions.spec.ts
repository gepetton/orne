import { requiredFixture } from './required-fixture'
import { expect, test } from './market-browser-fixture'
import { domesticSourceNames, domesticStockNames } from '../src/lib/market/domestic-stock-view-format'
import { controlDomesticKrwStream } from './domestic-stock-fixture'

test('a sparse Hyundai quote commits its consumer only', async ({ page }) => {
  const stream = await controlDomesticKrwStream(page)
  await page.route(/\/src\/main\.tsx(?:\?|$)/, route => route.fulfill({
    contentType: 'application/javascript',
    body: "import '/tests/market-quote-subscribers.fixture.tsx'",
  }))
  await page.goto('/')
  await expect.poll(stream.requests).toEqual([''])
  const now = await page.evaluate(() => Date.now())
  const items = [...domesticStockNames.keys()].map(instrumentId => ({
    instrumentId, sourceInstrument: domesticSourceNames(instrumentId)[0], state: 'available', value: '1000',
    asOf: new Date(now - 1000).toISOString(), fxObservedAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 30000).toISOString(),
  }))
  await stream.send('snapshot', { items })
  const hyundai = page.locator('#demo-hyundai')
  const hynix = page.locator('#demo-sk-hynix')
  await expect(hynix).toHaveText('1000')
  await expect(hyundai).toHaveText('1000')
  const previousCommits = await hynix.getAttribute('data-commits')
  expect(previousCommits).toBeTruthy()
  await stream.send('quotes', { items: [{ ...items.find(item => item.instrumentId === 'binance:HYUNDAIUSDT'), value: '1100' }] })
  await expect(hyundai).toHaveText('1100')
  await expect(hynix).toHaveAttribute('data-commits', requiredFixture(previousCommits))
})
