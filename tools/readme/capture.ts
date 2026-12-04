import type { Page } from '@playwright/test'
import { test, expect, marketFixtures } from '../../tests/market-browser-fixture'
import { arenaAccount, arenaBuyingPower, arenaFixture, arenaProduct, arenaSession, contestId } from '../../tests/arena-fixture'
import { mockDomesticStocks, mockDomesticStockStream, type StockFixture } from '../../tests/domestic-stock-fixture'

// Every number below is an invented sample. None is a market quote.
const now = new Date('2026-11-20T22:00:00Z')
const usd: Record<string, [string, string]> = {
  NVDA: ['142.80', '1.84'], AAPL: ['231.15', '0.42'], TSLA: ['318.40', '-1.27'], MSFT: ['436.90', '0.31'], AMZN: ['204.55', '0.88'],
  SOXL: ['31.26', '4.12'], KORU: ['9.84', '2.36'], SOXS: ['18.92', '-4.05'], SPY: ['598.20', '0.24'], QQQ: ['512.75', '0.47'],
  BTC: ['96420.00', '1.12'], ETH: ['3384.50', '-0.64'], SOL: ['214.30', '2.05'], XRP: ['1.4820', '-0.92'],
  XAU: ['2684.10', '0.18'], XAG: ['31.42', '-0.35'], CL: ['71.84', '-0.76'], BZ: ['75.30', '-0.58'], NATGAS: ['3.126', '1.44'], COPPER: ['4.218', '0.27'],
  OPENAI: ['412.00', '0.95'], ANT: ['268.50', '1.38'], SPCX: ['186.20', '-0.44'],
}
const wonQuotes = Object.fromEntries(Object.entries({
  SAMSUNG: ['78400', '1.29'], SKHYNIX: ['214500', '2.63'], HYUNDAI: ['268000', '-0.74'], NAVER: ['198500', '0.51'],
  LGELECTRONICS: ['96200', '-0.31'], HANMI: ['112300', '3.02'], SAMSUNGEM: ['148700', '0.68'],
}).map(([key, [value, percent]]) => {
  const baseline = Math.round(Number(value) / (1 + Number(percent) / 100))
  return [key, { value, percent, absolute: String(Number(value) - baseline), baseline: String(baseline) }]
}))
const won: Record<string, StockFixture> = Object.fromEntries(Object.entries(wonQuotes).map(([key, { value, percent, absolute, baseline }]) =>
  [key, { value, comparison: { baseline, absolute, percent, source: 'provider' as const } }]))

function sample(instrument: string, currency: string | null) {
  const symbol = /^binance:([A-Z0-9]+)USDT$/.exec(instrument)?.[1] ?? ''
  if (wonQuotes[symbol]) return wonQuotes[symbol]
  if (currency === 'KRW') {
    const [dollars, percent] = usd[symbol] ?? ['87.65', '0.73'], value = Math.round(Number(dollars) * 1345.76)
    return { value: String(value), percent, absolute: String(Math.round(value - value / (1 + Number(percent) / 100))) }
  }
  const [value, percent] = usd[symbol] ?? ['87.65', '0.73']
  const places = value.split('.')[1]?.length ?? 2
  return { value, percent, absolute: (Number(value) - Number(value) / (1 + Number(percent) / 100)).toFixed(places) }
}

// A repeatable walk that ends on the sample value.
function bars(interval: string, last: number, places: number) {
  const minutes = interval.endsWith('m') ? Number(interval.replace('m', '')) : 0
  const count = minutes ? 150 : interval === '1d' ? 120 : interval === '1w' ? 80 : interval === '1M' ? 36 : 4
  const openTime = (back: number) => {
    const date = new Date(now)
    if (minutes) return new Date(Math.floor(now.getTime() / (minutes * 60_000)) * minutes * 60_000 - back * minutes * 60_000)
    date.setUTCHours(0, 0, 0, 0)
    if (interval === '1d') date.setUTCDate(date.getUTCDate() - back)
    if (interval === '1w') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) - back * 7)
    if (interval === '1M') date.setUTCMonth(date.getUTCMonth() - back, 1)
    if (interval === '1y') date.setUTCFullYear(date.getUTCFullYear() - back, 0, 1)
    return date
  }
  let seed = 20261120
  const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
  const swing = minutes ? 0.0016 : interval === '1d' ? 0.012 : 0.03
  const closes = [last]
  for (let index = 1; index <= count; index++) {
    closes.push(closes[index - 1] / (1 + (random() - 0.47) * swing * 2 + Math.sin(index / 9) * swing * 0.35))
  }
  return Array.from({ length: count }, (_, index) => {
    const back = count - 1 - index
    const open = closes[back + 1], close = closes[back]
    const high = Math.max(open, close) * (1 + random() * swing * 0.6), low = Math.min(open, close) * (1 - random() * swing * 0.6)
    const volume = String(Math.round(40 + random() * 160 + Math.abs(close - open) / last * 60_000))
    return { openTime: openTime(back).toISOString(), open: open.toFixed(places), high: high.toFixed(places), low: low.toFixed(places), close: close.toFixed(places), volume, sourceVolume: { quantity: volume } }
  })
}

const api = 'https://api.orne.test/api/v1'
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString()

async function sampleMarket(page: Page) {
  await mockDomesticStocks(page, () => won)
  await mockDomesticStockStream(page, () => won)
  await page.route(`${api}/indices/kospi-estimate`, route => route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: {
    unit: 'pt', value: '2748.36', status: 'available', reasons: [], asOf: ago(20),
    estimateCloseChange: { percent: '0.84', closesAt: '2026-11-20T06:30:00Z', referenceReceivedAt: '2026-11-20T06:29:40Z' },
  } }))
  await page.route(`${api}/instruments/**`, route => {
    const url = new URL(route.request().url()), headers = { 'Access-Control-Allow-Origin': '*' }
    const [instrument, resource] = url.pathname.split('/instruments/')[1].split('/').map(decodeURIComponent)
    const currency = url.searchParams.get('currency')
    if (instrument === 'reference-prices' && !resource) {
      return route.fulfill({ headers, json: { items: url.searchParams.getAll('item').map(key => {
        const [id, unit] = key.split('|'), { value, absolute, percent } = sample(id, unit)
        return { key, currency: unit, value, status: 'single_market', reasons: [], asOf: ago(20), changeBasis: { kind: 'utc_day_estimate' }, change: { absolute, percent } }
      }) } })
    }
    if (instrument === 'reference-prices') return route.fulfill({ headers, status: 204 })
    if (resource === 'reference-price') {
      const { value, absolute, percent } = sample(instrument, currency)
      return route.fulfill({ headers, json: { status: 'single_market', value, currency, reasons: [], asOf: ago(20), changeBasis: { kind: 'utc_day_estimate' }, change: { absolute, percent } } })
    }
    if (resource === 'reference-bars' || resource === 'candles' || resource === 'bars') {
      const { value } = sample(instrument, currency)
      return route.fulfill({ headers, json: { status: 'available', reasons: [], nextBefore: null,
        barType: resource === 'candles' ? 'exchange_trade_ohlcv' : 'sampled_converted_reference',
        items: bars(url.searchParams.get('interval') ?? '1m', Number(value), currency === 'KRW' ? 0 : value.split('.')[1]?.length ?? 2) } })
    }
    return route.fallback()
  })
}

const nvidia = { ...arenaProduct, code: 'NVDAUSDT', marketId: 'binance-nvda', assetId: 'nvda', instrumentId: 'binance:NVDAUSDT', assetCategory: 'equity', currency: 'USD' }
const board = [
  ['모멘텀 봇', 'bot', '18.42'], ['느린복리', 'human', '15.07'], ['새벽매매', 'human', '12.34'], ['평균회귀 봇', 'bot', '9.86'], ['반도체한우물', 'human', '7.21'],
  ['서현', 'human', '3.41'], ['분할매수', 'human', '2.95'], ['추세추종 봇', 'bot', '1.48'], ['장기투자', 'human', '0.62'], ['단타연습', 'human', '-1.37'],
].map(([nickname, kind, returnPercent], index) => ({
  participantId: nickname === '서현' ? 'p-1' : `p-${index + 2}`, memberId: `m-${index}`, nickname, kind, rank: index + 1, returnPercent,
  equityKrw: String(Math.round(100_000_000 * (1 + Number(returnPercent) / 100))), valuationStatus: 'available',
}))

async function sampleArena(page: Page) {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route(`${api}/**`, route => {
    const path = new URL(route.request().url()).pathname
    const end = (name: string) => path.endsWith('/' + name)
    if (end('spot-products') || end('leverage-products')) return route.fulfill({ json: { items: [nvidia], nextCursor: null } })
    if (end('account')) return route.fulfill({ json: { ...arenaAccount, balances: [{ currency: 'KRW', availableCash: '76400000', reservedCash: '0', totalCash: '76400000', isolatedMargin: '0' }] } })
    if (end('buying-power')) return route.fulfill({ json: { ...arenaBuyingPower, evaluatedAt: ago(5), availableKrw: '76400000', buyingPowerKrw: '76400000', equityKrw: '103410000' } })
    if (end('spot-positions')) return route.fulfill({ json: { items: [{ ...nvidia, productRuleId: nvidia.id, quantity: '120', reservedQuantity: '0', availableQuantity: '120' }], nextCursor: null } })
    if (end('spot-positions/rule1')) return route.fulfill({ json: { ...nvidia, productRuleId: nvidia.id, quantity: '120', reservedQuantity: '0', availableQuantity: '120' } })
    if (end('spot-executions')) return route.fulfill({ json: { items: new URL(route.request().url()).searchParams.get('after') ? [] : [{ productRuleId: nvidia.id, currency: 'USD', sequence: 1, quantity: '120', side: 'buy', cashAmount: '16560' }], nextCursor: null } })
    if (end('leaderboard') || end('friends-leaderboard')) {
      return route.fulfill({ json: { items: board, mine: path.includes('/me/') ? { ...board[5], totalPnl: '3410000', reason: null } : null, eligibleCount: 128, evaluatedCount: 128, status: 'available', reason: null, provisional: true, evaluatedAt: ago(30), nextOffset: null } })
    }
    return route.fallback()
  })
}

async function samplePractice(page: Page) {
  await arenaSession(page)
  const product = (symbol: string, currency: string) => ({ id: `product-${symbol}`, code: symbol, marketId: `binance-${symbol.toLowerCase()}`, assetId: symbol, currency, unit: 'contract', quantityStep: '0.01', maxQuantity: '1000', feeRate: '0.00015' })
  const products = [product('NVDA', 'USD'), product('AAPL', 'USD'), product('TSLA', 'USD'), product('SOXL', 'USD'), product('MSFT', 'USD')]
  const held = [['NVDA', '12', '131.40'], ['SOXL', '40', '28.75'], ['TSLA', '5', '326.10']].map(([symbol, quantity, entry]) => {
    const price = Number(usd[symbol][0]), amount = Number(quantity), gain = (price - Number(entry)) * amount, fx = 1345.76
    return {
      position: { marketId: `binance-${symbol.toLowerCase()}`, instrumentId: `binance:${symbol}USDT`, currency: 'USD', unit: 'contract', quantity, availableQuantity: quantity, reservedQuantity: '0', averageEntryPrice: entry },
      productId: `product-${symbol}`, status: 'available', reason: null,
      value: { netProceeds: (price * amount).toFixed(2), unrealizedNet: gain.toFixed(2), netReturnPercent: (gain / (Number(entry) * amount) * 100).toFixed(2) },
      reporting: { status: 'available', netProceedsKrw: (price * amount * fx).toFixed(0), unrealizedNetKrw: (gain * fx).toFixed(0), assetPnlKrw: (gain * fx).toFixed(0), fxPnlKrw: '0' },
    }
  })
  const total = (field: 'netProceedsKrw' | 'unrealizedNetKrw') => held.reduce((sum, item) => sum + Number(item.reporting[field]), 0)
  await page.route(`${api}/me/personal-account**`, route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/personal-account')) return route.fulfill({ json: { id: 'a0000000-0000-0000-0000-000000000001', mode: 'cashless_personal' } })
    if (path.endsWith('/products')) return route.fulfill({ json: { items: products, nextCursor: null } })
    if (path.endsWith('/valuation')) return route.fulfill({ json: { items: held, nextCursor: null } })
    if (path.endsWith('/valuation-summary')) {
      const basis = total('netProceedsKrw') - total('unrealizedNetKrw')
      return route.fulfill({ json: { evaluatedAt: ago(5), currency: 'KRW', positionCount: held.length, status: 'available', netProceedsKrw: String(total('netProceedsKrw')),
        remainingBasisKrw: String(basis), unrealizedNetKrw: String(total('unrealizedNetKrw')), netReturnPercent: (total('unrealizedNetKrw') / basis * 100).toFixed(2) } })
    }
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
}

const shots = [
  { name: 'market', path: '/', ready: '.market-featured-item [data-price-value]' },
  { name: 'detail', path: '/markets/demo-nvda-usdc', ready: '.candle-legend time' },
  { name: 'practice', path: '/practice', ready: '.personal-trading-page', sample: samplePractice },
  { name: 'arena', path: '/competitions?contest=' + contestId, ready: 'main', sample: sampleArena },
]

for (const [device, viewport] of [['pc', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${device} ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      for (const shot of shots) {
        test(shot.name, async ({ page }) => {
          await page.clock.setFixedTime(now)
          await page.addInitScript(value => localStorage.setItem('orne:theme', value), theme)
          await page.route('**/site-status.json', route => route.fulfill({ json: { maintenance: false } }))
          await marketFixtures(page)
          if (shot.sample) await shot.sample(page)
          await sampleMarket(page)
          await page.goto(shot.path)
          await expect(page.locator(shot.ready).first()).toBeVisible()
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await page.evaluate(() => document.fonts.ready)
          await page.waitForTimeout(1500)
          await page.screenshot({ path: `test-results/readme/${shot.name}-${device}-${theme}.png`, animations: 'disabled' })
        })
      }
    })
  }
}
