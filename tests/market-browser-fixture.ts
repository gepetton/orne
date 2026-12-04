import { test as base, type Page } from '@playwright/test'
import { mockDomesticStocks, mockDomesticStockStream, publicStreamPath } from './domestic-stock-fixture'

export const test = base.extend({
  context: async ({ context }, run) => {
    // Page fixtures can serve explicit responses. Everything else stays on the test server.
    await context.route('**/*', route => {
      const host = new URL(route.request().url()).hostname
      return host === '127.0.0.1' ? route.continue() : route.abort('blockedbyclient')
    })
    await run(context)
  },
})
export { expect } from '@playwright/test'

export async function marketFixtures(page: Page) {
  await mockDomesticStocks(page, () => ({ NAVER: { value: '198500' } }))
  await mockDomesticStockStream(page)
  await page.route('**/market-view/domestic-krw-stream*', route => route.fulfill({ status: 503 }))
  await page.route('https://api.exchangerate.dev/v1/latest/USD?symbols=KRW', route => route.fulfill({
    json: { result: 'success', base: 'USD', rates: { KRW: 1345.76 }, sources: { KRW: 'live' }, stale: { KRW: false },
      effective_at: { KRW: '2026-11-20T21:59:59Z' }, timestamp: '2026-11-21T14:00:45Z' },
  }))
  await page.route('https://api.orne.test/api/v1/**', route => {
    const url = new URL(route.request().url())
    const { pathname, searchParams } = url
    const headers = { 'Access-Control-Allow-Origin': '*' }
    if (pathname === publicStreamPath) return route.fallback()
    if (pathname.endsWith('/reference-prices')) return route.fulfill({ headers, status: 404 })
    if (pathname.endsWith('/reference-prices/stream')) {
      return route.fulfill({ headers, status: 503 })
    }
    if (pathname.endsWith('/reference-price')) {
      const currency = searchParams.get('currency')
      const value = currency === 'KRW' ? '183456' : '123.45'
      return route.fulfill({ headers, json: {
        status: 'single_market', value, currency, reasons: [], asOf: new Date(Date.now() - 120_000).toISOString(),
        changeBasis: { kind: 'utc_day_estimate' },
        change: { absolute: '1.23', percent: '1.01' },
      } })
    }
    if (pathname.endsWith('/reference-bars') || pathname.endsWith('/candles')) {
      const interval = searchParams.get('interval') ?? '1m'
      const minutes = Number(interval.replace('m', ''))
      const bucketTime = (index: number) => {
        if (interval === '1y') return Date.UTC(2023 + index, 0, 1)
        if (interval === '1M') return Date.UTC(2026, 8 + index, 1)
        if (interval === '1w') return Date.UTC(2026, 10, 2 + index * 7)
        if (interval === '1d') return Date.UTC(2026, 10, 13 + index)
        return Date.UTC(2026, 10, 18, 0, index * (Number.isFinite(minutes) ? minutes : 1))
      }
      const inWon = searchParams.get('currency') === 'KRW'
      const first = inWon ? ['198100','198900','198000','198450'] : ['121.00','123.00','120.00','122.00']
      const last = inWon ? ['198450','198900','198400','198500'] : ['122.00','124.00','121.00','123.00']
      const count = interval.endsWith('m') ? 60 : 3
      const items = Array.from({ length: count }, (_, index) => {
        const [open, high, low, close] = index === count - 1 ? last : first
        return { openTime: new Date(bucketTime(index)).toISOString(), open, high, low, close, volume: '12', sourceVolume: { quantity: '12' } }
      })
      return route.fulfill({ headers, json: {
        status: 'available', reasons: [], nextBefore: null,
        barType: pathname.endsWith('/candles') ? 'exchange_trade_ohlcv' : 'sampled_converted_reference', items,
      } })
    }
    if (pathname.endsWith('/indices/kospi-estimate')) {
      return route.fulfill({ headers, json: { value: null, percentChange: null, status: 'unavailable', reasons: ['PUBLICATION_DISABLED'] } })
    }
    return route.fulfill({ headers, status: 503, json: { code: 'UNAVAILABLE' } })
  })
}
