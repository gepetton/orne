// Seven view-only Korean stocks: on screen only while the server lists them, and never in a trading catalog.
import { test, expect, type Page } from '@playwright/test'
import { answerQuotesFromRest, controlDomesticKrwStream } from './domestic-stock-fixture'
import { arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'
import { quotePriceText } from './quote-price'

const stocks = { DOOSENER: '두산에너빌리티', DOOSBOT: '두산로보틱스', KBFG: 'KB금융', LGENERGY: 'LG에너지솔루션', SSBIOLOGICS: '삼성바이오로직스', KIA: '기아', KAKAO: '카카오' }
const names = Object.values(stocks), anyName = new RegExp(names.join('|') + '|Bitget')
const listed = Object.keys(stocks).map(symbol => ({ id: `bitget:${symbol}USDT`, symbol, category: 'equity' }))
const iso = (ms: number) => new Date(ms).toISOString()

async function market(page: Page, state: { open: boolean }) {
  const asked: string[] = [], intervals: string[] = []
  await page.route('https://api.orne.test/**', route => route.fulfill({ json: { items: [], status: 'unavailable', reasons: [], value: null, nextBefore: null } }))
  await page.route('**/api/v1/instruments', route => route.fulfill({ json: { items: [{ id: 'binance:SAMSUNGUSDT' }, ...state.open ? listed : []] } }))
  answerQuotesFromRest(page)
  await controlDomesticKrwStream(page)
  // A request of a page that has just been left has no clock to read and needs no answer.
  const now = () => page.evaluate(() => Date.now()).catch(() => null)
  await page.route('**/instruments/reference-prices?**', async route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item'), at = await now()
    asked.push(...keys)
    if (at === null) return route.abort()
    const close = { sessionDate: '2026-12-24', closesAt: '2026-12-24T11:00:00Z' }
    return route.fulfill({ json: { items: keys.map(key => ({ key, value: '104642.07642', currency: key.split('|')[1], status: 'single_market', reasons: [], asOf: iso(at - 500), display: null, lastDisplay: null,
      pricing: { method: 'usdt_usd_oxr_v1', fxSource: 'open_exchange_rates', fxPublishedAt: iso(at - 60_000), fxExpiresAt: iso(at + 3_600_000) },
      // KIA has no close yet: its change stays empty.
      ...(key.startsWith('bitget:KIA') ? { change: null, changeBasis: { kind: 'regular_session_close_estimate', timeZone: 'Asia/Seoul', ...close, reason: 'SESSION_CLOSE_MISSING' } }
        : { change: { absolute: '700', percent: '0.67', baselineValue: '103942', currentAsOf: iso(at - 500), comparison: 'after_market_close_estimate', ...close },
          changeBasis: { kind: 'after_market_close_estimate', timeZone: 'Asia/Seoul', captureMethod: 'observed_book_midpoint', reason: null, ...close } }) })) } })
  })
  await page.route('**/reference-bars?**', async route => {
    const url = new URL(route.request().url()), at = await now()
    if (at === null) return route.abort()
    const minute = Math.floor(at / 60_000) * 60_000
    if (url.pathname.includes('bitget')) intervals.push(url.searchParams.get('interval') ?? '')
    const row = (time: number) => ({ openTime: iso(time), open: '104000', high: '104900', low: '103900', close: '104600', sourceVolume: { quantity: '100', quoteVolume: '7500', tradeCount: null } })
    return route.fulfill({ json: { status: 'available', reasons: [], barType: 'sampled_converted_reference', nextBefore: null, pricing: { method: 'usdt_usd_oxr_v1' }, items: [3, 2].map(ago => row(minute - ago * 60_000)) } })
  })
  return { asked, intervals }
}

test('nothing names the stocks while the server does not list them', async ({ page }) => {
  const f = await market(page, { open: false })
  for (const path of ['/', '/markets/category/domestic', '/markets/category/stocks', '/data-sources']) {
    const read = page.waitForResponse(response => response.url().endsWith('/api/v1/instruments'))
    await page.goto(path)
    await read
    await expect(page.locator('main')).toContainText(path === '/data-sources' ? '데이터 출처' : '삼성전기')
    await expect(page.locator('body')).not.toContainText(anyName)
  }
  await page.goto('/markets/kia')
  await expect(page.getByRole('link', { name: '마켓으로 돌아가기' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText(anyName)
  await expect(page).toHaveTitle('오르네')
  expect(f.asked.filter(key => key.startsWith('bitget:'))).toEqual([])
})

test('listed stocks show price, change and chart like other Korean stocks, without orders, and leave when withdrawn', async ({ page }) => {
  await page.clock.install({ time: Date.parse('2026-12-25T02:30:00Z') })
  const state = { open: true }, f = await market(page, state)
  await page.goto('/')
  const card = (id: string) => page.locator(`[data-market-card="${id}"]`)
  await expect(page.locator('[data-market-card]').filter({ hasText: anyName })).toHaveCount(names.length)
  await card('kakao').scrollIntoViewIfNeeded()
  await page.clock.runFor(500)
  await expect(card('kakao').locator('[data-price-value]')).toHaveAttribute('data-price-value', '104642')
  await expect(card('kakao')).toContainText('+0.67%')
  await page.goto('/markets/category/domestic')
  const tiles = page.locator('.macro-tile-name')
  await expect(tiles).toHaveText(['삼성전자', 'SK하이닉스', '현대자동차', 'NAVER', 'LG전자', '한미반도체', '삼성전기', ...names, 'KODEX 200 ETF'])

  await page.goto('/markets/kakao')
  await expect(page).toHaveTitle('카카오 | 오르네')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('104,642원')
  await expect(page.locator('.detail-pair')).toHaveText('KAKAO/USDT')
  await expect(page.getByTestId('quote-change')).toHaveText('(+0.67%)')
  await expect(page.getByRole('region', { name: '캔들 차트' })).toHaveAttribute('data-bars', '3')
  expect(f.intervals).toContain('1m')
  await expect(page.locator('main').getByRole('button', { name: /매수|매도|주문/ })).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText(/체결 건수|1주/)
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '추정가 안내' })).toContainText('Bitget USDT-M Futures 가격 × 바이낸스 USDT/USD × Open Exchange Rates USD/KRW (시간당)')
  await page.goto('/data-sources')
  await expect(page.getByRole('link', { name: 'Bitget USDT-M Futures' })).toBeVisible()

  await page.goto('/markets/kia')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('104,642원')
  await expect(page.getByTestId('quote-change')).toHaveCount(0)
  state.open = false
  await page.clock.fastForward(61_000)
  await page.clock.runFor(15_000)
  await expect(page.locator('body')).not.toContainText(anyName)
})

test('practice and Arena never list the stocks', async ({ page }) => {
  await market(page, { open: true })
  await page.goto('/practice')
  const list = page.locator('.terminal-instruments')
  await expect(list).toContainText('삼성전자')
  await expect(list).not.toContainText(anyName)
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route('**/spot-products*', route => route.fulfill({ json: { items: [arenaProduct, ...listed.map(({ id, symbol }) => ({
    ...arenaProduct, id: symbol, code: `${symbol}USDT`, assetId: symbol.toLowerCase(), marketId: `bitget-${symbol.toLowerCase()}`, instrumentId: id, assetCategory: 'equity' }))], nextCursor: null } }))
  await page.goto(`/competitions/trade?contest=${contestId}`)
  await expect(list.locator('.terminal-instrument-heading strong')).toHaveText(['삼성전자'])
  await expect(list).not.toContainText(/DOOS|KBFG|LGENERGY|SSBIO|KIA|KAKAO/)
})
