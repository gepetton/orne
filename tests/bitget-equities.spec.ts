// Stocks on screen only while the server lists them: those from Bitget are view-only and never in a trading catalog.
import { test, expect, type Page } from '@playwright/test'
import { answerQuotesFromRest, controlDomesticKrwStream } from './domestic-stock-fixture'
import { arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'
import { quotePriceText } from './quote-price'

const stocks = { DOOSENER: '두산에너빌리티', DOOSBOT: '두산로보틱스', KBFG: 'KB금융', LGENERGY: 'LG에너지솔루션', SSBIOLOGICS: '삼성바이오로직스', KIA: '기아', KAKAO: '카카오' }
const names = Object.values(stocks), anyName = new RegExp(names.join('|') + '|Bitget')
const listed = Object.keys(stocks).map(symbol => ({ id: `bitget:${symbol}USDT`, symbol, category: 'equity' }))
const abroad = { 'binance:MUUSDT': '마이크론', 'binance:SNDKUSDT': '샌디스크', 'binance:INTCUSDT': '인텔', 'bitget:KIOXIAUSDT': '키옥시아' }
const abroadNames = Object.values(abroad)
const iso = (ms: number) => new Date(ms).toISOString()

async function market(page: Page, state: { open: boolean; abroad?: boolean }) {
  const asked: string[] = [], intervals: string[] = []
  await page.route('https://api.orne.test/**', route => route.fulfill({ json: { items: [], status: 'unavailable', reasons: [], value: null, nextBefore: null } }))
  await page.route('**/api/v1/instruments', route => route.fulfill({ json: { items: [{ id: 'binance:SAMSUNGUSDT' }, ...state.open ? listed : [], ...state.abroad ? Object.keys(abroad).map(id => ({ id })) : []] } }))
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
      ...(key.startsWith('bitget:KIOXIA') ? { value: key.endsWith('KRW') ? '104642.07642' : '71.5', change: { absolute: '1.5', percent: '2.14', baselineValue: '70', currentAsOf: iso(at - 500), comparison: 'regular_session_close_estimate', sessionDate: '2026-12-24', closesAt: '2026-12-24T06:30:00Z' },
        changeBasis: { kind: 'regular_session_close_estimate', market: 'JP', timeZone: 'Asia/Tokyo', captureMethod: 'observed_book_midpoint', reason: null, sessionDate: '2026-12-24', closesAt: '2026-12-24T06:30:00Z' } }
        : key.startsWith('bitget:KIAUSDT') ? { change: null, changeBasis: { kind: 'regular_session_close_estimate', timeZone: 'Asia/Seoul', ...close, reason: 'SESSION_CLOSE_MISSING' } }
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
  for (const path of ['/', '/data-sources']) {
    const read = page.waitForResponse(response => response.url().endsWith('/api/v1/instruments'))
    await page.goto(path)
    await read
    await expect(page.locator('main')).toContainText(path === '/data-sources' ? '데이터 출처' : '삼성전기')
    await expect(page.locator('body')).not.toContainText(anyName)
    await expect(page.locator('body')).not.toContainText(new RegExp(abroadNames.join('|')))
  }
  await page.goto('/markets/micron')
  await expect(page.getByRole('link', { name: '마켓으로 돌아가기' })).toBeVisible()
  await expect(page).toHaveTitle('오르네')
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

  await page.goto('/markets/kakao')
  await expect(page).toHaveTitle('카카오 24시간 시세, 야간·주말 실시간 차트 | 오르네')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('104,642원')
  await expect(page.locator('.detail-pair')).toHaveText('KAKAO/USDT')
  await expect(page.getByTestId('quote-change')).toHaveText('(+0.67%)')
  await expect(page.getByRole('region', { name: '캔들 차트' })).toHaveAttribute('data-bars', '3')
  expect(f.intervals).toContain('1m')
  await expect(page.locator('main').getByRole('button', { name: /매수|매도|주문/ })).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText(/체결 건수|1주/)
  await page.goto('/data-sources')
  await expect(page.getByRole('link', { name: 'Bitget USDT-M Futures' })).toBeVisible()
  await expect(page.locator('.policy-facts')).toContainText([/Bitget USDT-M Futures 호가 중간값에 Binance 현물 USDT\/USD와 Open Exchange Rates의 시간당 USD\/KRW를 곱합니다\./])

  await page.goto('/markets/kia')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('104,642원')
  await expect(page.getByTestId('quote-change')).toHaveCount(0)
  state.open = false
  await page.clock.fastForward(61_000)
  await page.clock.runFor(15_000)
  await expect(page.locator('body')).not.toContainText(anyName)
})

test('the American stocks and Kioxia stand behind Amazon, and only Kioxia is named as a Bitget price', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page.clock.install({ time: Date.parse('2026-12-25T02:30:00Z') })
  await market(page, { open: false, abroad: true })
  await page.goto('/')
  const rows = page.locator('[data-home-section="overseas"] [data-market-card]')
  await expect(rows).toHaveCount(12)
  expect(await rows.evaluateAll(cards => cards.map(card => card.getAttribute('data-market-card')).slice(-8))).toEqual(
    ['demo-amzn-usdc', 'micron', 'sandisk', 'intel', 'kioxia', 'anthropic-pre-ipo', 'openai-pre-ipo', 'demo-spacex-candidate'])
  const tape = page.getByRole('list', { name: '실시간 시세' })
  await expect(tape).toContainText('마이크론')
  await expect(tape).toContainText('샌디스크')
  await expect(tape).not.toContainText(/인텔|키옥시아/)

  await page.goto('/markets/kioxia')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('$71.50')
  await expect(page.getByTestId('krw-equivalent')).toHaveText('104,642원')
  await expect(page.getByTestId('quote-change')).toHaveText('(+2.14%)')
  await expect(page.locator('.detail-pair')).toHaveText('KIOXIA/USDT')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await expect(page.locator('main').getByRole('button', { name: /매수|매도|주문/ })).toHaveCount(0)
  await page.goto('/markets/micron')
  await expect(page).toHaveTitle('마이크론 24시간 시세, 주말 실시간 차트 | 오르네')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/markets\/micron$/)
  await page.goto('/data-sources')
  await expect(page.locator('.policy-facts').first()).toContainText('키옥시아')
  await expect(page.locator('main')).not.toContainText(/마이크론|샌디스크|인텔/)
})

test('practice and Arena never list the Bitget stocks', async ({ page }) => {
  await market(page, { open: true })
  await page.goto('/practice')
  const list = page.locator('.terminal-instruments')
  await expect(list).toContainText('삼성전자')
  await expect(list).not.toContainText(anyName)
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route('**/spot-products*', route => route.fulfill({ json: { items: [arenaProduct, { ...arenaProduct, id: 'mu', code: 'MUUSDT', assetId: 'mu', marketId: 'binance-mu', instrumentId: 'binance:MUUSDT', assetCategory: 'equity', currency: 'USD' }, ...listed.map(({ id, symbol }) => ({
    ...arenaProduct, id: symbol, code: `${symbol}USDT`, assetId: symbol.toLowerCase(), marketId: `bitget-${symbol.toLowerCase()}`, instrumentId: id, assetCategory: 'equity' }))], nextCursor: null } }))
  await page.goto(`/arena/trade?contest=${contestId}`)
  await expect(list.locator('.terminal-instrument-heading strong')).toHaveText(['삼성전자', '마이크론'])
  await expect(list).not.toContainText(/DOOS|KBFG|LGENERGY|SSBIO|KIA|KAKAO/)
})
