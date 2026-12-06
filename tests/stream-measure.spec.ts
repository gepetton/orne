import { expect, test, marketFixtures } from './market-browser-fixture'
import type { Page, TestInfo } from '@playwright/test'
import { arenaAccount, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'
import { installStreamMeter, readStreamMeter, resetStreamMeter } from './stream-measure-fixture'

// Rerunnable quote delivery measurement. Prints one STREAM-MEASURE line per screen and mode.
const settleMs = 4_000
const windowMs = Number(process.env.ORNE_STREAM_MEASURE_MS ?? 10_000)
const api = 'https://api.orne.test/api/v1'
const product = (symbol: string, id = symbol) => ({
  ...arenaProduct, id, code: `${symbol.toUpperCase()}USDT`, assetId: symbol, marketId: `binance-${symbol}`, instrumentId: `binance:${symbol.toUpperCase()}USDT`,
})
const arenaProducts = [arenaProduct, product('btc'), product('eth'), product('cl'), product('nvda'), product('hyundai')]
// Positions in products that left the catalog read their product separately and quote per row.
const delisted = [product('sol'), product('xrp')]

async function arena(page: Page) {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route(`${api}/**`, route => {
    const path = new URL(route.request().url()).pathname
    if (!path.includes(`/me/competitions/${contestId}/`)) return route.fallback()
    if (path.endsWith('/account')) return route.fulfill({ json: { ...arenaAccount, balances: [{ currency: 'USDT', availableCash: '100000', reservedCash: '0', isolatedMargin: '600' }] } })
    if (path.endsWith('/spot-products') || path.endsWith('/leverage-products')) return route.fulfill({ json: { items: arenaProducts, nextCursor: null } })
    const held = arenaProducts.slice(1, 5)
    if (path.endsWith('/spot-positions')) {
      return route.fulfill({ json: { items: held.map(item => ({ ...item, productRuleId: item.id, quantity: '2', reservedQuantity: '0', availableQuantity: '2' })), nextCursor: null } })
    }
    const margins = [...held, ...delisted]
    const margin = /\/leverage-positions\/margin(\d+)\/product$/.exec(path)
    if (margin) return route.fulfill({ json: { ...margins[Number(margin[1])], tradingEnabled: false } })
    if (path.endsWith('/leverage-positions')) {
      return route.fulfill({ json: { items: margins.map((item, index) => ({ marginId: `margin${index}`, productRuleId: item.id, currency: 'USDT', side: index % 2 ? 'short' : 'long', quantity: '2', averageEntryPrice: '100', postedMargin: '150', contributedMargin: '150' })), nextCursor: null } })
    }
    return route.fallback()
  })
}

async function practice(page: Page) {
  const member = { id: 'a0000000-0000-0000-0000-000000000001', createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T00:00:00Z' }
  await arenaSession(page)
  const products = ['samsung', 'nvda', 'cl', 'btc'].map((symbol, index) => ({
    id: `b0000000-0000-0000-0000-00000000000${index}`, code: `${symbol.toUpperCase()}-UNIT`, marketId: `binance-${symbol}`, assetId: symbol.toUpperCase(),
    currency: 'USDT', unit: 'contract', quantityStep: '0.01', maxQuantity: '100', feeRate: '0.00015',
  }))
  await page.route(`${api}/**`, route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path.startsWith('/auth/')) return route.fulfill({ json: { member, provider: 'google' } })
    if (!path.startsWith('/me/personal-account')) return route.fallback()
    if (path === '/me/personal-account') return route.fulfill({ json: { id: member.id, mode: 'cashless_personal' } })
    if (path.endsWith('/products')) return route.fulfill({ json: { items: products, nextCursor: null } })
    if (path.endsWith('/valuation-summary')) return route.fulfill({ json: { evaluatedAt: '2026-11-19T00:00:00Z', currency: 'KRW', positionCount: 4, status: 'unavailable', netProceedsKrw: null, remainingBasisKrw: null, unrealizedNetKrw: null, netReturnPercent: null } })
    if (path.endsWith('/valuation')) {
      return route.fulfill({ json: { items: products.map(item => ({
        position: { marketId: item.marketId, instrumentId: `binance:${item.marketId.slice(8).toUpperCase()}USDT`, currency: 'USDT', unit: 'contract', quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '100' },
        value: null, reporting: { status: 'unavailable', unrealizedNetKrw: null, assetPnlKrw: null, fxPnlKrw: null },
      })), nextCursor: null } })
    }
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
}

const screens: { name: string; setup?: (page: Page) => Promise<void>; path: string; after?: (page: Page) => Promise<void> }[] = [
  { name: 'market-home', path: '/' },
  { name: 'detail-overseas', path: '/markets/wti-spot' },
  { name: 'detail-domestic', path: '/markets/demo-hyundai' },
  { name: 'practice', setup: practice, path: '/practice' },
  { name: 'arena-spot', setup: arena, path: `/competitions/trade?contest=${contestId}` },
  {
    name: 'arena-futures', setup: arena, path: `/competitions/trade?contest=${contestId}`,
    after: page => page.getByRole('button', { name: '선물 매매', exact: true }).click(),
  },
]

async function record(testInfo: TestInfo, result: Record<string, unknown>) {
  console.log('STREAM-MEASURE ' + JSON.stringify(result))
  await testInfo.attach(`${result.screen}-${result.mode}.json`, { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
}

for (const unified of [false, true]) {
  for (const screen of screens) {
    test(`${screen.name} quote delivery (${unified ? 'unified capability' : 'without capability'})`, async ({ page }, testInfo) => {
      test.setTimeout(settleMs + windowMs + 30_000)
      await installStreamMeter(page, { unified })
      await marketFixtures(page)
      await screen.setup?.(page)
      await page.goto(screen.path)
      await screen.after?.(page)
      await page.waitForTimeout(settleMs)
      const settle = await readStreamMeter(page)
      await resetStreamMeter(page)
      await page.waitForTimeout(windowMs)
      const window = await readStreamMeter(page)
      expect(window.openStreams).toBeGreaterThan(0)
      const seconds = window.durationMs / 1000
      await record(testInfo, {
        screen: screen.name, mode: unified ? 'unified' : 'legacy', openStreams: window.openStreams, byKind: window.byKind,
        streamsOpenedDuringLoad: settle.streamsOpened, streamsOpenedDuringWindow: window.streamsOpened,
        bytesPerSecond: Math.round(window.streamBytes / seconds), eventsPerSecond: Number((window.streamEvents / seconds).toFixed(2)),
        loadStreamBytes: settle.streamBytes, restQuoteRequests: settle.restQuoteRequests + window.restQuoteRequests,
        subscriptionPosts: settle.subscriptionPosts + window.subscriptionPosts, windowSeconds: seconds,
      })
    })
  }
}
