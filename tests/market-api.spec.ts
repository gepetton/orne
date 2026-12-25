import { requiredFixture } from './required-fixture'
import { controlDomesticKrwStream, controlDomesticStockStream, mockDomesticStocks, mockDomesticStockStream, type StockFixture } from './domestic-stock-fixture'
import { test, expect, type Page } from '@playwright/test'
import { aggregateDomesticMinutes } from '../src/lib/candle-data'
import { parseDomesticMinutePage } from '../src/lib/market/domestic-stock-view-format'
import { marketViewResponse } from '../edge/market-fx-view'
import { parseMarketFxView } from '../src/lib/market/market-fx-view-format'
import { quotePriceText } from './quote-price'
const API = 'https://api.orne.test/api/v1'
const homeFxUrl = 'https://api.exchangerate.dev/v1/latest/USD?symbols=KRW'
const homeFxObservedAt = '2026-11-20T21:59:59Z'
const homeFxSample = {
  result: 'success', base: 'USD', rates: { KRW: 1345.76 }, sources: { KRW: 'live' }, stale: { KRW: false },
  market_session: 'weekend', effective_at: { KRW: homeFxObservedAt }, timestamp: '2026-11-21T14:00:45Z',
}
function homeFxValues(page: Page) {
  return page.locator('[data-home-fx]').evaluateAll(nodes => nodes.map(node =>
    node.querySelector('[role="img"]')?.getAttribute('aria-label') || node.textContent?.trim()
  ))
}

async function setTabVisible(page: Page, visible: boolean) {
  await page.evaluate(show => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show })
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: show ? 'visible' : 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  }, visible)
}

test('historical closing anchor shows calculated change and truthful price-guide provenance', async ({ page }) => {
  await sources(page)
  await page.route(`${API}/instruments/**/reference-price?**`, route => route.fulfill({ json: {
    value: '165000', currency: 'USD', status: 'single_market', reasons: [], asOf: new Date().toISOString(),
    changeBasis: { kind: 'regular_session_close_estimate', sessionDate: '2026-11-12', captureMethod: 'historical_trade_close', recoveredAt: new Date().toISOString() },
    change: { absolute: '25000', percent: '17.857142857142857143', baselineValue: '140000' },
  } }))
  await page.goto('/markets/demo-aapl-usdc')
  await expect(page.locator('.detail-change-basis')).toHaveText('마감 대비')
  await expect(page.getByTestId('quote-change')).toContainText('17.86%')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).not.toContainText('기준 거래일')
  await guide.getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  const detail = page.getByRole('region', { name: '애플 가격 기준' })
  await expect(detail).toContainText('기준 거래일: 2026-11-12')
  await expect(detail).toContainText('과거봉 복원 기준:')
  await expect(detail).toContainText('기준 시각 직전 1분봉 종가')
})
async function sources(page: Page, empty = false) {
  const paths: string[] = []
  await mockDomesticStocks(page)
  await page.route(homeFxUrl, route => route.fulfill({ json: homeFxSample }))
  // History fixtures exercise server bars without an extra live bar from the quote.
  const asOf = new Date(Date.now() - 120000).toISOString()
  await page.route(`${API}/**`, route => {
    const url = new URL(route.request().url()); paths.push(url.pathname + url.search)
    if (url.pathname.endsWith('/reference-prices')) return route.fulfill({ status: 404, json: {} })
    if (url.pathname.endsWith('reference-price')) return route.fulfill({ json: { value: '123.45', currency: url.searchParams.get('currency'), status: 'single_market', reasons: [], asOf, changeBasis: { kind: 'utc_day_estimate', sessionDate: '2026-11-13' }, change: { absolute: '1.23', percent: '1.01' } } })
    if (url.pathname.endsWith('kospi-estimate')) return route.fulfill({ json: { value: null, absoluteChange: null, percentChange: null, status: 'unavailable', reasons: ['PUBLICATION_DISABLED'] } })
    if (url.pathname.endsWith('reference-rates')) return route.fulfill({ json: { items: [{ id: 'usd-krw', baseCurrency: 'USD', quoteCurrency: 'KRW', baseAmount: 1, latest: { value: '1350.12', periodStart: '2026-11-05' }, absoluteChange: '2.3', percentChange: '0.17', status: 'available', reasons: [], attribution: 'ECB', sourceUrl: 'https://www.ecb.europa.eu/', sourceNotices: ['ECB daily reference. Not executable.'] }] } })
    if (/candles|reference-bars/.test(url.pathname)) return route.fulfill({ json: { status: empty ? 'unavailable' : 'available', reasons: [], nextBefore: null, barType: url.pathname.endsWith('reference-bars') ? 'sampled_converted_reference' : 'exchange_trade_ohlcv', items: empty ? [] : [{ openTime: '2026-11-05T10:01:00Z', open: '122', high: '124', low: '121', close: '123', volume: '40', sourceVolume: null }, { openTime: '2026-11-05T10:00:00Z', open: '120', high: '123', low: '119', close: '122', volume: '20', sourceVolume: { quantity: '20', quoteVolume: '2440', tradeCount: 3 } }] } })
    return route.fulfill({ json: {} })
  })
  return paths
}
test.describe('market time display', () => {
  test.use({ timezoneId: 'UTC' })

  test('shows KST even with a previously saved UTC preference', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('orne:timezone', 'UTC'))
    await sources(page)
    await page.goto('/markets/demo-naver')
    await expect(page.locator('.candle-legend time')).toHaveText('11. 05. 19:01')
    await page.goto('/settings')
    await expect(page.locator('#settings-timezone')).toHaveText('한국 표준시 (KST)')
    await expect(page.getByText('데이터 상태 미리보기', { exact: true })).toHaveCount(0)
  })
})
test('home uses real response currencies and preserves unavailable KOSPI', { tag: '@smoke' }, async ({ page }) => {
  await sources(page)
  let homeReads = 0
  await page.route(homeFxUrl, async route => {
    homeReads++
    const request = route.request()
    expect(request.method()).toBe('GET')
    const headers = await request.allHeaders()
    expect(headers.referer).toBeUndefined()
    expect(headers.cookie).toBeUndefined()
    expect(headers.authorization).toBeUndefined()
    await route.fulfill({ json: homeFxSample })
  })
  await page.goto('/')
  const samsung = page.locator('[data-live-quote="demo-smsn-usdc"]').first()
  await expect(samsung.getByRole('img', { name: '123', exact: true })).toBeVisible()
  await expect(samsung.locator('small')).toHaveText('원')
  await expect(samsung).not.toHaveAttribute('title', /./)
  await expect(page.locator('[data-live-quote="wti-spot"]').last().getByRole('img', { name: '123.45', exact: true })).toBeVisible()
  await expect(page.locator('.market-board-main [data-live-quote="wti-spot"] small')).toHaveText('$')
  const headline = page.getByRole('list', { name: '주요 시세' })
  const kospi = headline.locator('[data-live-quote="demo-kospi"]')
  await expect(kospi).toContainText('가격 제공 준비 중')
  await expect(kospi.locator('[aria-hidden="true"]')).toHaveText('—')
  const fx = headline.locator('[data-live-quote="demo-usd-krw"]')
  await expect(fx).toBeVisible()
  await expect.poll(() => homeFxValues(page)).toEqual(['1,345.76'])
  await expect(fx).not.toContainText('%')
  await expect(headline).not.toContainText('ECB')
  expect(homeReads).toBe(1)
  const footer = page.getByRole('contentinfo')
  const credit = footer.getByRole('link', { name: 'Rates by Exchangerate.dev', exact: true })
  await expect(credit).toBeVisible()
  await expect(credit).toHaveAttribute('href', /^https:\/\/exchangerate\.dev\/?$/)
  await expect(footer.locator('.site-footer-fx')).toHaveText('Rates by Exchangerate.dev 15분 지연')
  await expect(headline.locator('[title]')).toHaveCount(0)
  // The index and the exchange rate have no page of their own.
  for (const label of ['코스피', 'USD/KRW']) await expect(headline.getByRole('listitem').filter({ hasText: label }).getByRole('link')).toHaveCount(0)
  await expect(page.getByText('ECB daily reference. Not executable.')).not.toBeVisible()
  await expect(page.getByText('Binance USD-M Futures · 국내 계약 참고가격은', { exact: false })).not.toBeVisible()
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).not.toContainText('ECB daily reference. Not executable.')
  await expect(guide.locator('.price-guide-popover-content p')).toHaveCount(2)
  await expect(guide).toContainText('실제 거래가격과 다를 수 있어요.')
  await expect(guide.getByRole('link', { name: '데이터 출처와 가격 안내' })).toHaveAttribute('href', '/data-sources')
  await page.keyboard.press('Escape')
  await expect(guide).not.toBeVisible()
  await page.getByRole('contentinfo').getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('heading', { name: '데이터 출처와 가격 안내', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'ECB 유로 외환 기준환율' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Binance USD-M Futures', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Apache 2.0 라이선스' })).toBeVisible()
  await expect(page.getByText('등락률 계산', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '마켓 보기', exact: true })).toHaveCount(0)
  await expect(page.getByText('현재 웹 화면에는 합성 예시 데이터를 표시하며', { exact: false })).toHaveCount(0)
})
test.describe('home FX market view', () => {
  const viewPath = '/market-view/usd-krw'
  const observedAt = '2026-11-23T13:59:00Z'
  const currentTime = '2026-11-23T14:16:00Z'
  function view(percent: string, renderedAt = currentTime, rate = '1350.5', change?: string) {
    return `<span data-orne-fx-change="1" data-observed-at="${observedAt}" data-rate="${rate}" data-rendered-at="${renderedAt}" data-weekend="0" data-baseline-date="2026-11-20"${change ? ` data-change="${change}"` : ''}>${percent}</span>`
  }

  for (const percent of ['+0.42%', '-0.42%', '0.00%', '']) {
    test(`shares one server observation with ${percent || 'no close percentage'}`, async ({ page }) => {
      await page.clock.install({ time: new Date(currentTime) })
      await sources(page)
      let viewReads = 0
      let providerReads = 0
      await page.route(viewPath, route => {
        viewReads++
        expect(route.request().method()).toBe('GET')
        expect(route.request().postData()).toBeNull()
        return route.fulfill({ contentType: 'text/html', body: view(percent) })
      })
      await page.route(homeFxUrl, route => {
        providerReads++
        return route.fulfill({ json: homeFxSample })
      })
      await page.goto('/')
      await expect.poll(() => homeFxValues(page)).toEqual(['1,350.50'])
      const changes = page.locator('[data-home-fx-change]')
      if (percent) {
        await expect(changes).toHaveText([percent])
        await expect(changes.first()).toHaveAttribute('title', '2026-11-20 뉴욕 17:00 마감 대비 · 11. 23. 22:59 KST 관측')
      } else {
        await expect(changes).toHaveCount(0)
      }
      await expect(page.getByRole('contentinfo').locator('.site-footer-fx')).toHaveText('Rates by Exchangerate.dev 15분 지연')
      expect({ viewReads, providerReads }).toEqual({ viewReads: 1, providerReads: 0 })
    })
  }

  test('shows the KRW change and the close basis with their source time', async ({ page }) => {
    await page.clock.install({ time: new Date(currentTime) })
    await sources(page)
    await page.route(viewPath, route => route.fulfill({ contentType: 'text/html', body: view('+0.42%', currentTime, '1350.5', '+5.65') }))
    await page.goto('/')
    await expect.poll(() => homeFxValues(page)).toEqual(['1,350.50'])
    await expect(page.locator('[data-home-fx-change]')).toHaveText(['+5.65 +0.42%'])
    await expect(page.locator('[data-home-fx-change]').last()).toHaveAttribute('data-baseline-date', '2026-11-20')
    expect(await page.locator('[data-home-fx]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-observed-at'))))
      .toEqual([observedAt])
    const now = Date.parse(currentTime)
    expect(parseMarketFxView(view('+0.42%', currentTime, '1350.5', '+5.65'), now)?.change).toBe('+5.65')
    expect(parseMarketFxView(view('+0.42%'), now)?.change).toBeNull()
    for (const invalid of [view('', currentTime, '1350.5', '+5.65'), view('+0.42%', currentTime, '1350.5', '-0.00'), view('+0.42%', currentTime, '1350.5', '+5.6')]) {
      expect(parseMarketFxView(invalid, now)).toBeNull()
    }
  })

  for (const scenario of ['expired', 'offline'] as const) {
    test(`uses only the direct observation when the server view is ${scenario}`, async ({ page }) => {
      await page.clock.install({ time: new Date(currentTime) })
      await sources(page)
      let providerReads = 0
      let viewReads = 0
      await page.route(viewPath, route => {
        viewReads++
        return scenario === 'offline'
          ? route.fulfill({ status: 503, body: '' })
          : route.fulfill({ contentType: 'text/html', body: view('+0.42%', '2026-11-23T14:00:00Z') })
      })
      await page.route(homeFxUrl, route => {
        providerReads++
        return route.fulfill({ json: homeFxSample })
      })
      await page.goto('/')
      await expect.poll(() => homeFxValues(page)).toEqual(['1,345.76'])
      await expect(page.locator('[data-home-fx-change]')).toHaveCount(0)
      const footer = page.getByRole('contentinfo')
      await expect(footer.locator('.site-footer-fx')).toHaveText('Rates by Exchangerate.dev 15분 지연')
      expect({ viewReads, providerReads }).toEqual({ viewReads: 1, providerReads: 1 })
    })
  }

  test('keeps the valid FX pair while a refresh is pending, then replaces both values', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.clock.install({ time: new Date(currentTime) })
    await sources(page)
    let releaseRefresh!: () => void
    const pending = new Promise<void>(resolve => { releaseRefresh = resolve })
    let viewReads = 0
    await page.route(viewPath, async route => {
      if (++viewReads === 1) return route.fulfill({ contentType: 'text/html', body: view('+0.42%') })
      await pending
      return route.fulfill({ contentType: 'text/html', body: view('+0.39%', '2026-11-23T14:30:55Z', '1350.1') })
    })
    await page.goto('/')
    const change = page.locator('.market-headline-estimates [data-home-fx-change]')
    await expect(change).toHaveText('+0.42%')
    await page.clock.fastForward(14 * 60_000 + 56_000)
    await expect.poll(() => viewReads).toBe(2)
    await expect(change).toHaveText('+0.42%')
    await expect.poll(() => homeFxValues(page)).toEqual(['1,350.50', '1,350.50'])
    releaseRefresh()
    await expect(change).toHaveText('+0.39%')
    await expect.poll(() => homeFxValues(page)).toEqual(['1,350.10', '1,350.10'])
  })

  test('keeps the FX pair across expiry and replaces it when the server recovers', async ({ page }) => {
    await page.clock.install({ time: new Date(currentTime) })
    await sources(page)
    let viewReads = 0
    let providerReads = 0
    await page.route(homeFxUrl, route => {
      providerReads++
      return route.fulfill({ json: homeFxSample })
    })
    await page.route(viewPath, route => {
      viewReads++
      if (viewReads === 2) return route.fulfill({ status: 204, body: '' })
      if (viewReads === 3) return route.fulfill({ status: 503, body: '' })
      return route.fulfill({ contentType: 'text/html', body: viewReads === 1
        ? view('+0.42%')
        : view('+0.39%', '2026-11-23T14:31:15Z', '1350.1') })
    })
    await page.goto('/')
    const change = page.locator('[data-home-fx-change]')
    await expect(change).toHaveText(['+0.42%'])
    const earlyReply = page.waitForResponse(response => response.url().endsWith(viewPath) && response.status() === 204)
    await page.clock.fastForward(14 * 60_000 + 56_000)
    await earlyReply
    await expect.poll(() => viewReads).toBe(2)
    await expect(change).toHaveText(['+0.42%'])
    const expiredReply = page.waitForResponse(response => response.url().endsWith(viewPath) && response.status() === 503)
    await page.clock.fastForward(5_000)
    await expiredReply
    await expect(change).toHaveText(['+0.42%'])
    await expect.poll(() => homeFxValues(page)).toEqual(['1,350.50'])
    await page.clock.fastForward(31_000)
    await expect(change).toHaveText(['+0.39%'])
    await expect.poll(() => homeFxValues(page)).toEqual(['1,350.10'])
    expect({ viewReads, providerReads }).toEqual({ viewReads: 4, providerReads: 0 })
  })
})

test('home FX refreshes while visible, clears errors and stale rates, and keeps ECB out of the home quote', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-23T00:35:00Z') })
  await sources(page)
  let reads = 0
  const effective = '2026-11-23T00:17:40Z'
  await page.route(homeFxUrl, route => {
    reads++
    const weekday = { ...homeFxSample, market_session: 'open', effective_at: { KRW: effective } }
    if (reads === 2) return route.fulfill({ json: { ...weekday, stale: { KRW: true } } })
    if (reads === 3) return route.fulfill({ status: 503, body: '' })
    return route.fulfill({ json: weekday })
  })
  await page.goto('/')
  await expect.poll(() => homeFxValues(page)).toEqual(['1,345.76'])
  const footer = page.getByRole('contentinfo')
  await expect(footer.locator('.site-footer-fx')).toHaveText('Rates by Exchangerate.dev 15분 지연')
  await setTabVisible(page, false)
  await page.clock.fastForward(31 * 60_000)
  expect(reads).toBe(1)
  await setTabVisible(page, true)
  await expect.poll(() => reads).toBe(2)
  const blank = ['—']
  await expect.poll(() => homeFxValues(page)).toEqual(blank)
  await page.clock.fastForward(15 * 60_000 + 1000)
  await expect.poll(() => reads).toBe(3)
  await expect.poll(() => homeFxValues(page)).toEqual(blank)
  await page.clock.fastForward(15 * 60_000 + 1000)
  await expect.poll(() => homeFxValues(page)).toEqual(['1,345.76'])
  expect(reads).toBe(4)
})

test('home FX respects provider retry-after across a visibility change', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-21T14:41:00Z') })
  await sources(page)
  let reads = 0
  await page.route(homeFxUrl, route => {
    reads++
    return reads === 1
      ? route.fulfill({ status: 429, headers: { 'Retry-After': '1800', 'Access-Control-Expose-Headers': 'Retry-After' }, body: '' })
      : route.fulfill({ json: homeFxSample })
  })
  await page.goto('/')
  await expect.poll(() => reads).toBe(1)
  await expect.poll(() => homeFxValues(page)).toEqual(['—'])
  await setTabVisible(page, false)
  await page.clock.fastForward(16 * 60_000)
  await setTabVisible(page, true)
  await page.clock.fastForward(60_000)
  expect(reads).toBe(1)
  await page.clock.fastForward(13 * 60_000 + 1000)
  await expect.poll(() => homeFxValues(page)).toEqual(['1,345.76'])
  expect(reads).toBe(2)
})

test('KOSPI and FX remain readable without detail links or history requests', async ({ page }) => {
  const paths = await sources(page)
  const receivedAt = '2026-11-18T02:14:30.123Z'
  const attributions = '한국거래소 통계정보 · Hyperliquid / trade.xyz'
  let estimateCloseChange: { percent: string; closesAt: string; referenceReceivedAt: string } | undefined
  await page.route(`${API}/indices/kospi-estimate`, route => route.fulfill({ json: {
    unit: 'pt', value: '5115.46', absoluteChange: null, percentChange: null, estimateCloseChange, asOf: null, receivedAt,
    status: 'degraded', reasons: ['SOURCE_TIMESTAMP_UNAVAILABLE'],
    sources: [{ attribution: 'Hyperliquid / trade.xyz' }, { attribution: '한국거래소 통계정보' }],
  } }))
  await page.goto('/')
  const headline = page.getByRole('list', { name: '주요 시세' })
  const kospi = headline.getByRole('listitem').filter({ hasText: '코스피' })
  await expect(kospi.getByText('코스피', { exact: true })).toBeVisible()
  await expect(kospi).not.toContainText(attributions)
  await expect(page.getByRole('main')).not.toContainText('한국거래소 통계정보')
  await expect(page.getByRole('contentinfo')).not.toContainText('한국거래소 통계정보')
  await expect(kospi.getByRole('img', { name: '5,115.46', exact: true })).toBeVisible()
  await expect(kospi.locator('small')).toHaveCount(0)
  await expect(kospi.locator('.market-featured-change')).toHaveCount(0)
  estimateCloseChange = { percent: '-0.84', closesAt: '2026-11-17T11:00:00Z', referenceReceivedAt: '2026-11-17T10:59:57Z' }
  await page.reload()
  await expect(kospi.locator('.market-featured-change')).toHaveText('-0.84%')
  await expect(kospi.locator('.market-featured-change')).toHaveClass(/market-down/)
  await kospi.click()
  await headline.getByText('USD/KRW', { exact: false }).first().click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: '삼성전자 상세 정보' })).toHaveAttribute('href', '/markets/demo-smsn-usdc')

  for (const id of ['demo-kospi', 'demo-usd-krw', 'demo-jpy-krw', 'demo-eur-krw', 'demo-cny-krw']) {
    const category = id === 'demo-kospi' ? 'indices' : 'rates-commodities'
    await page.goto(`/markets/category/${category}`)
    await expect(page.getByRole('contentinfo')).not.toContainText('한국거래소 통계정보')
    await expect(page.getByRole('link', { name: 'Rates by Exchangerate.dev' })).toHaveCount(0)
    if (id === 'demo-usd-krw') {
      const ecb = page.locator(`[data-live-quote="${id}"]`)
      await expect(ecb.getByRole('img', { name: '1,350.12' })).toBeVisible()
      await expect(ecb).toContainText('+0.17%')
    }
    await expect(page.locator(`.macro-tile:has([data-live-quote="${id}"])`)).toBeVisible()
    await expect(page.locator(`a[href="/markets/${id}"]`)).toHaveCount(0)
    await page.goto(`/markets/${id}`)
    await expect(page).toHaveURL('/')
    await expect(page.locator('.asset-detail')).toHaveCount(0)
  }
  await page.getByRole('contentinfo').getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('link', { name: '한국거래소 통계정보', exact: true })).toBeVisible()
  expect(paths.filter(path => /\/kospi-estimate\/history|\/fx\/reference-rates\/[^/]+\/observations/.test(path))).toEqual([])
})
test('Anthropic leaves the IPO category and keeps ANT quotes and chart', async ({ page }) => {
  const paths = await sources(page)
  await page.goto('/')
  const anthropic = page.getByRole('link', { name: '앤트로픽 상세 정보' })
  await expect(anthropic).toHaveAttribute('href', '/markets/anthropic-pre-ipo')
  await expect(anthropic.getByText('IPO 예정')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'OpenAI 상세 정보' }).getByText('IPO 예정')).toBeVisible()
  // Companies show a ticker badge, never bundled or hotlinked logo artwork.
  await expect(anthropic.locator('.home-asset-icon img')).toHaveCount(0)
  await expect(anthropic.locator('.is-ticker .etf-icon-face')).toHaveAttribute('data-label', 'ANT')
  await expect(anthropic.getByRole('img', { name: '123.45', exact: true })).toBeVisible()
  expect(paths.filter(path => path.startsWith('/api/v1/instruments/reference-prices?'))
    .flatMap(path => new URLSearchParams(path.split('?')[1]).getAll('item'))).toContain('binance:ANTUSDT|USD')
  await anthropic.click()
  await expect(page.locator('.detail-pair')).toHaveText('ANT/USDT')
  await expect(page.locator('.detail-price-notice')).toContainText('표시된 모든 종목 가격은 참고용 추정가이며')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('$123.45')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
  const requested = paths.map(path => decodeURIComponent(path))
  expect(requested.some(path => path.includes('/binance:ANTUSDT/reference-price?currency=USD'))).toBe(true)
  expect(requested.some(path => path.includes('/binance:ANTUSDT/reference-bars?'))).toBe(true)
  expect(requested.some(path => path.includes('ANTHROPICUSDT'))).toBe(false)
  await page.goto('/markets/category/pre-ipo')
  await expect(page.locator('a[href="/markets/anthropic-pre-ipo"]')).toHaveCount(0)
  await expect(page.locator('a[href="/markets/openai-pre-ipo"]')).toBeVisible()
})
for (const { id, name, contract, icon, unit, price, tick, width } of [
  { id: 'silver-spot', name: '은', contract: 'XAG', icon: 'silver-ingot', unit: '트로이온스당 달러', price: '71.45', tick: '0.01', width: 390 },
  { id: 'copper-spot', name: '구리', contract: 'COPPER', icon: 'copper-coil', unit: '파운드당 달러', price: '5.123', tick: '0.001', width: 1440 },
]) {
  test(`commodity section opens the ${contract} quote and chart`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const paths = await sources(page)
    await page.route(`**/*${contract}USDT/reference-price?currency=USD`, route => route.fulfill({ json: {
      value: price, currency: 'USD', status: 'single_market', reasons: [], asOf: new Date(Date.now() - 120000).toISOString(),
      changeBasis: { kind: 'utc_day_estimate' }, change: { absolute: tick, percent: '0.02' },
    } }))
    await page.goto('/')
    const commodities = page.locator(width < 1180 ? '[data-home-section="oil"]' : '[data-home-section="commodities"]')
    await expect(commodities.locator('[data-market-card]')).toHaveCount(6)
    const card = commodities.getByRole('link', { name: `${name} 상세 정보` })
    await expect(card).toHaveAttribute('href', `/markets/${id}`)
    await expect(card.locator('img')).toHaveAttribute('src', `/assets/commodity-icons/${icon}.webp`)
    await expect(card.getByRole('img', { name: price, exact: true })).toBeVisible()
    await expect(card.getByTestId('quote-absolute')).toHaveText(`+${tick}`)
    await card.click()
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(page.locator('.detail-pair')).toHaveText(`${contract}/USDT · ${unit}`)
    await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe(`$${price}`)
    await expect(page.getByTestId('quote-absolute')).toHaveText(`+${tick}`)
    await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
    await expect(page.locator('.candle-legend b').last()).toHaveText(contract === 'COPPER' ? '123.000' : '123.00')
    expect(paths.map(decodeURIComponent).some(path => path.includes(`/binance:${contract}USDT/reference-bars?`))).toBe(true)
  })
}

test('USD chart requests converted history and preserves volume', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const paths = await sources(page); await page.goto('/markets/wti-spot')
  await expect.poll(() => quotePriceText(page.locator('[data-testid="quote-price"]'))).toContain('$123.45')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
  await expect(page.locator('[data-chart-skeleton]')).toHaveCount(0)
  await expect(page.getByText('일부 선을 표시하기에 봉이 부족합니다.', { exact: false })).toHaveCount(0)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-volume', 'true')
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('15m')
  await expect.poll(() => paths.some(path => /\/reference-bars\?/.test(path) && path.includes('interval=15m') && path.includes('currency=USD'))).toBe(true)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
  expect(errors).toEqual([])
})
test('converted detail exposes week, month and year without substituting missing history', async ({ page }) => {
  await sources(page)
  await page.route(/\/reference-bars\?/, route => {
    const query = new URL(route.request().url()).searchParams
    const interval = query.get('interval')
    const missing = interval === '1y' && query.get('currency') === 'USD'
    const now = new Date()
    const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const openTime = interval === '1y' ? Date.UTC(now.getUTCFullYear(), 0, 1)
      : interval === '1M' ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
      : interval === '1w' ? day - ((now.getUTCDay() + 6) % 7) * 86400000
      : Math.floor(now.getTime() / 60000) * 60000
    return route.fulfill({ json: {
      status: missing ? 'unavailable' : 'available',
      reasons: missing ? ['NO_REFERENCE_OBSERVATIONS_IN_RANGE'] : [],
      barType: 'sampled_converted_reference',
      nextBefore: null,
      items: missing ? [] : [{ openTime: new Date(openTime).toISOString(), open: '120', high: '124', low: '119', close: '123', sourceVolume: null }],
    } })
  })
  for (const [id, currency] of [['demo-naver', 'KRW'], ['demo-soxl-usd', 'USD']]) {
    await page.goto(`/markets/${id}`)
    const chart = page.getByRole('region', { name: '캔들 차트' })
    for (const [label, interval] of [['주', '1w'], ['월', '1M'], ['년', '1y']]) {
      const pending = page.waitForResponse(reply => {
        const url = new URL(reply.url())
        return url.pathname.endsWith('/reference-bars') && url.searchParams.get('currency') === currency && url.searchParams.get('interval') === interval
      })
      const button = chart.getByRole('button', { name: label, exact: true })
      await button.click()
      const response = await pending
      expect(response.ok()).toBe(true)
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect(chart).toHaveAttribute('data-bars', currency === 'USD' && interval === '1y' ? '0' : '1')
    }
    await expect(chart.locator('option[value="120m"]')).toBeDisabled()
  }
})
test('KRW detail shows only estimated bars and puts provenance in a popover', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const paths = await sources(page); await page.goto('/markets/demo-naver')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
  await expect(page.locator('[data-chart-skeleton]')).toHaveCount(0)
  await expect(page.getByText('일부 선을 표시하기에 봉이 부족합니다.', { exact: false })).toHaveCount(0)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-volume', 'true')
  expect(paths.some(path => path.includes('/reference-bars?') && path.includes('currency=KRW'))).toBe(true)
  await expect(page.getByRole('group', { name: '차트 통화' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '원본 USDT', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '출처와 기준' })).toHaveCount(0)
  const copy = page.getByRole('button', { name: '링크 복사', exact: true })
  await expect(copy.locator('svg path').first()).toBeAttached()
  await expect(copy).toHaveText('')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).toBeVisible()
  await expect(guide).not.toContainText('Binance USD-M Futures · Upbit')
  await expect(guide).toContainText('실제 거래가격과 다를 수 있어요.')
  expect(await guide.evaluate(el => el.getBoundingClientRect().width)).toBe(300)
  await page.keyboard.press('Escape')
  await expect(guide).not.toBeVisible()
  expect(paths.some(path => path.includes('/candles?'))).toBe(false)
  await expect.poll(() => quotePriceText(page.locator('[data-testid="quote-price"]'))).toContain('원')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await guide.getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('region', { name: 'NAVER 가격 기준' })).toContainText('Exchangerate.dev')
  await expect(page.getByText('주·월·년봉에는 해당 기간에 수집한 값만 들어갑니다.', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})
test('empty candles never use mock points or crash chart', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await sources(page, true); await page.goto('/markets/wti-spot')
  await expect(page.locator('[data-chart-skeleton]')).toBeVisible()
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '0')
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('3m')
  await expect(page.locator('[data-chart-skeleton]')).toBeVisible()
  expect(errors).toEqual([])
})

function candleRows(count: number, end = Date.UTC(2026, 10, 5, 12)) {
  return Array.from({ length: count }, (_, index) => ({ openTime: new Date(end - index * 60000).toISOString(), open: '120', high: '124', low: '119', close: '123', volume: index % 3 ? '40' : null }))
}
async function candlePages(page: Page, rows = candleRows(1200)) {
  await sources(page)
  const requests: URL[] = []
  let fail = false, blocked = false
  let held: (() => Promise<void>) | undefined
  let hold = false
  await page.route(/\/instruments\/[^/]+\/(candles|reference-bars)\?/, async route => {
    const url = new URL(route.request().url()); requests.push(url)
    const before = url.searchParams.get('before')
    const after = url.searchParams.get('after')
    const items = rows.filter(row => (!before || Date.parse(row.openTime) < Date.parse(before)) && (!after || Date.parse(row.openTime) >= Date.parse(after)))
    const response = () => route.fulfill({ json: { status: blocked ? 'unavailable' : 'available', reasons: blocked ? ['HISTORICAL_SOURCE_POLICY_UNRESOLVED'] : [], barType: url.pathname.endsWith('reference-bars') ? 'sampled_converted_reference' : 'exchange_trade_ohlcv', items: blocked ? [] : items.slice(0, 500), nextBefore: !blocked && items.length > 500 ? items[499].openTime : null } })
    if (before && fail) return route.fulfill({ status: 503, json: {} })
    if (before && hold) { held = response; return }
    return response()
  })
  return { requests, fail: (value: boolean) => { fail = value }, block: () => { blocked = true }, hold: () => { hold = true }, release: async () => { hold = false; await held?.() } }
}

test('native history cursor merges pages, preserves inspected time, and ends without duplicates', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const api = await candlePages(page)
  await page.goto('/markets/wti-spot')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '500')
  const canvas = page.getByRole('group', { name: '가격과 거래량 차트.', exact: false })
  api.hold()
  await expect(chart).toHaveAttribute('data-visible-to', /\d+/)
  const latestRightEdge = await chart.getAttribute('data-visible-to')
  await canvas.focus(); await canvas.press('Home')
  await expect.poll(() => api.requests.some(url => url.searchParams.has('before'))).toBe(true)
  await expect(chart).not.toHaveAttribute('data-visible-to', requiredFixture(latestRightEdge))
  const from = await chart.getAttribute('data-visible-from')
  const to = await chart.getAttribute('data-visible-to')
  await api.release()
  await expect(chart).toHaveAttribute('data-bars', '1000')
  // Prepending fills formerly empty space left of the first bar; the inspected right edge stays fixed.
  await expect(chart).toHaveAttribute('data-visible-to', requiredFixture(to))
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect(chart).toHaveAttribute('data-bars', '1200')
  await expect(page.locator('.candle-history')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '최신으로', exact: true })).toHaveCount(0)
  const pages = api.requests.filter(url => url.searchParams.has('before'))
  expect(pages).toHaveLength(2)
  expect(pages[0].searchParams.get('from')).toBe(pages[1].searchParams.get('from'))
  expect(pages[0].searchParams.get('to')).toBe(pages[1].searchParams.get('to'))
  expect(Date.parse(requiredFixture(pages[1].searchParams.get('before')))).toBeLessThan(Date.parse(requiredFixture(pages[0].searchParams.get('before'))))
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('End')
  await expect(chart).not.toHaveAttribute('data-visible-from', requiredFixture(from))
  expect(errors).toEqual([])
})

test('failed history retries the same cursor and preserves existing bars', async ({ page }) => {
  const api = await candlePages(page); await page.goto('/markets/wti-spot')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '500')
  api.fail(true)
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect(page.getByRole('alert')).toContainText('이전 차트를 불러오지 못했습니다')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '500')
  api.fail(false)
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('End')
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '1000')
  const pages = api.requests.filter(url => url.searchParams.has('before'))
  expect(pages[0].search).toBe(pages[1].search)
})

test('candle history keeps its cursor and viewport through a capacity wait and resumes when visible', async ({ page }) => {
  await page.clock.install()
  await candlePages(page)
  const pages: string[] = []
  await page.route(/\/instruments\/[^/]+\/(candles|reference-bars)\?/, route => {
    const url = new URL(route.request().url())
    if (url.searchParams.has('before')) {
      pages.push(url.search)
      if (pages.length === 1) return route.fulfill({ status: 503, headers: {
        'Retry-After': '30', 'Access-Control-Expose-Headers': 'Retry-After',
      }, json: { code: 'READ_GROUP_CAPACITY' } })
    }
    return route.fallback()
  })
  await page.goto('/markets/wti-spot')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '500')
  const denied = page.waitForResponse(reply => reply.status() === 503 && reply.url().includes('before='))
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await denied
  await expect(chart).toHaveAttribute('data-visible-to', /\d+/)
  const edge = await chart.getAttribute('data-visible-to')
  await page.clock.fastForward(20_000)
  await expect(chart).toHaveAttribute('data-bars', '500')
  await expect(page.getByText('이전 차트를 불러오지 못했습니다', { exact: false })).toHaveCount(0)
  expect(pages).toHaveLength(1)
  await setTabVisible(page, false)
  await page.clock.fastForward(20_000)
  expect(pages).toHaveLength(1)
  await setTabVisible(page, true)
  await expect(chart).toHaveAttribute('data-bars', '1000')
  await expect(chart).toHaveAttribute('data-visible-to', requiredFixture(edge))
  expect(pages).toEqual([pages[0], pages[0]])
})

test('a limited candle poll keeps the visible bars and reopens its rolling window at recovery', async ({ page }) => {
  // Converted windows end on the next minute. Start 20 s into a minute so the refusal (about 15 s
  // later) and the recovery (40 s after it) fall in different minutes.
  await page.clock.install({ time: Math.floor(Date.now() / 60_000) * 60_000 + 20_000 })
  const rows = candleRows(20, Date.now() - 120_000)
  await candlePages(page, rows)
  let waiting = false
  const attempts: URL[] = []
  await page.route(/\/instruments\/[^/]+\/(candles|reference-bars)\?/, route => {
    attempts.push(new URL(route.request().url()))
    return waiting ? route.fulfill({ status: 429, headers: {
      'Retry-After': '40', 'Access-Control-Expose-Headers': 'Retry-After',
    }, json: { code: 'READ_GROUP_CAPACITY' } }) : route.fallback()
  })
  await page.goto('/markets/wti-spot')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '20')
  waiting = true
  const refused = page.waitForResponse(reply => reply.status() === 429 && /\/(candles|reference-bars)\?/.test(reply.url()))
  await page.clock.fastForward(16_000)
  await refused
  const first = attempts.length
  const deniedWindow = requiredFixture(requiredFixture(attempts.at(-1)).searchParams.get('to'))
  rows.unshift({ ...rows[0], openTime: new Date(Date.parse(rows[0].openTime) + 60_000).toISOString(), close: '124' })
  waiting = false
  await page.clock.fastForward(30_000)
  await expect(chart).toHaveAttribute('data-bars', '20')
  expect(attempts).toHaveLength(first)
  await page.clock.fastForward(11_000)
  await expect(chart).toHaveAttribute('data-bars', '21')
  expect(attempts).toHaveLength(first + 1)
  expect(Date.parse(requiredFixture(requiredFixture(attempts.at(-1)).searchParams.get('to'))) - Date.parse(deniedWindow)).toBeGreaterThanOrEqual(40_000)
})

test('observations recover an initial quota refusal and preserve their quote and change during a later capacity wait', async ({ page }) => {
  await page.clock.install()
  await sources(page)
  let blockHistory = true, blockSnapshot = false, sourceUnavailable = false
  const history: string[] = []
  let snapshotReads = 0
  const observation = { periodStart: '2026-11-05', value: '4.90', valueStatus: 'available', publishedAt: null }
  const source = { status: 'available', reasons: [], attribution: 'Test fixture', sourceUrl: '', sourceNotices: [] }
  const headers = { 'Retry-After': '20', 'Access-Control-Expose-Headers': 'Retry-After' }
  await page.route(`${API}/macro/series/us-treasury-10y/observations?**`, route => {
    history.push(route.request().url())
    if (blockHistory) return route.fulfill({ status: 429, headers, json: { code: 'READ_GROUP_CAPACITY' } })
    return route.fulfill({ json: { ...source, items: [observation], nextBefore: null } })
  })
  await page.route(`${API}/macro/snapshot?seriesId=us-treasury-10y`, route => {
    snapshotReads++
    if (blockSnapshot) return route.fulfill({ status: 503, headers, json: { code: 'READ_GROUP_CAPACITY' } })
    return route.fulfill({ json: { items: [{ ...source, seriesId: 'us-treasury-10y', unit: 'percent', frequency: 'daily',
      status: sourceUnavailable ? 'unavailable' : 'available', latest: sourceUnavailable ? null : observation,
      previous: null, absoluteChange: sourceUnavailable ? null : '-0.05', basisPointChange: sourceUnavailable ? null : '-5',
      changeStatus: sourceUnavailable ? 'unavailable' : 'available' }] } })
  })
  const refused = page.waitForResponse(reply => reply.status() === 429 && reply.url().includes('/observations?'))
  await page.goto('/markets/us-treasury-10y')
  await refused
  const price = page.getByTestId('quote-price')
  const change = page.getByTestId('quote-change')
  const chart = page.getByRole('region', { name: '관측값 차트', exact: true })
  await expect.poll(() => quotePriceText(price)).toContain('4.90')
  await expect(change).toHaveText('-5.00 bp')
  const first = history.length
  blockHistory = false
  await page.clock.fastForward(10_000)
  expect(history).toHaveLength(first)
  await page.clock.fastForward(11_000)
  await expect(chart).toHaveAttribute('data-points', '1')
  expect(history.at(-1)).toBe(history[0])
  blockSnapshot = true
  const paused = page.waitForResponse(reply => reply.status() === 503 && reply.url().includes('/macro/snapshot'))
  await page.clock.fastForward(300_000)
  await paused
  await expect.poll(() => quotePriceText(price)).toContain('4.90')
  await expect(change).toHaveText('-5.00 bp')
  const reads = snapshotReads
  blockSnapshot = false
  sourceUnavailable = true
  await page.clock.fastForward(10_000)
  expect(snapshotReads).toBe(reads)
  await expect.poll(() => quotePriceText(price)).toContain('4.90')
  await page.clock.fastForward(11_000)
  await expect(page.getByRole('status').filter({ hasText: '가격 제공 준비 중' })).toBeVisible()
  await expect(price).toHaveCount(0)
  expect(snapshotReads).toBe(reads + 1)
})

test('refresh keeps loaded history and viewport while updating overlapping candles', async ({ page }) => {
  // The 1m refresh window is relative to now; pin now just after the fixture's newest bar.
  const end = Date.UTC(2026, 10, 5, 12)
  await page.clock.install({ time: end + 30000 })
  const rows = candleRows(1200, end)
  const api = await candlePages(page, rows); await page.goto('/markets/wti-spot')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '500')
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect(chart).toHaveAttribute('data-bars', '1000')
  await expect(chart).toHaveAttribute('data-visible-from', /\d+/)
  const from = await chart.getAttribute('data-visible-from')
  const requests = api.requests.length
  rows.unshift({ ...rows[0], openTime: new Date(Date.parse(rows[0].openTime) + 60000).toISOString(), close: '123.99' })
  await page.clock.fastForward(61000)
  await expect.poll(() => api.requests.length).toBeGreaterThan(requests)
  await expect(chart).toHaveAttribute('data-bars', '1001')
  await expect(chart).toHaveAttribute('data-visible-from', requiredFixture(from))
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('End')
  await expect(page.locator('.candle-legend')).toContainText('123.99')
})

test('interval change discards an in-flight history request', async ({ page }) => {
  const api = await candlePages(page); await page.goto('/markets/demo-naver')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '500')
  api.hold()
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect.poll(() => api.requests.some(url => url.searchParams.has('before'))).toBe(true)
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('5m')
  await expect(chart).toHaveAttribute('data-bars', '500')
  await api.release()
  await expect(chart).toHaveAttribute('data-bars', '500')
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('15m')
  await expect.poll(() => api.requests.at(-1)?.searchParams.get('interval')).toBe('15m')
  expect(api.requests.at(-1)?.searchParams.has('before')).toBe(false)
})

test('historical policy denial clears cached chart instead of retaining forbidden points', async ({ page }) => {
  const api = await candlePages(page); await page.goto('/markets/demo-naver')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '500')
  api.block()
  await page.getByRole('group', { name: '가격과 거래량 차트.', exact: false }).press('Home')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '0')
  await expect(page.getByRole('alert')).toContainText('현재 이 차트 데이터를 제공할 수 없습니다')
  expect(api.requests.at(-1)?.pathname.endsWith('reference-bars')).toBe(true)
  expect(api.requests.at(-1)?.searchParams.get('currency')).toBe('KRW')
})


test('missing and invalid reference volumes do not crash the price chart', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await sources(page)
  await page.route(/\/reference-bars\?/, route => route.fulfill({ json: {
    status: 'available', reasons: [], nextBefore: null, barType: 'sampled_converted_reference',
    items: [null, { quantity: 'invalid' }, { quantity: '0' }].map((sourceVolume, index) => ({
      openTime: new Date(Date.UTC(2026, 10, 5, 10, index)).toISOString(),
      open: '120', high: '124', low: '119', close: '123', sourceVolume,
    })),
  } }))
  await page.goto('/markets/demo-naver')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '3')
  // A genuine zero is a valid observation; missing/invalid quantities are omitted.
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-volume', 'true')
  await expect(page.getByRole('heading', { name: 'NAVER', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})


test('dragging toward older candles automatically loads history without extra controls', async ({ page }) => {
  const api = await candlePages(page)
  await page.goto('/markets/wti-spot')
  const chart = page.locator('.candle-chart')
  await expect(chart).toHaveAttribute('data-bars', '500')
  const bounds = requiredFixture((await page.locator('.candle-canvas').boundingBox()))
  for (let attempt = 0; attempt < 5 && !api.requests.some(url => url.searchParams.has('before')); attempt++) {
    await page.mouse.move(bounds.x + 100, bounds.y + 120)
    await page.mouse.down()
    await page.mouse.move(bounds.x + bounds.width - 160, bounds.y + 120, { steps: 20 })
    await page.mouse.up()
    await page.waitForTimeout(150)
  }
  await expect(chart).toHaveAttribute('data-bars', '1000')
  await expect(page.locator('.candle-history')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /이전 봉 더 보기|최신으로/ })).toHaveCount(0)
  expect(api.requests.filter(url => url.searchParams.has('before'))).toHaveLength(1)
})


for (const reduced of [false, true]) test(`market price rolls by tick direction, reduced motion=${reduced}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await sources(page)
  let value: string | null = '189500'
  await page.clock.install()
  const stream = await controlDomesticStockStream(page)
  const sample = () => ({ SAMSUNG: { value, comparison: {
    baseline: '189000', absolute: String(Number(value) - 189000), percent: (((Number(value) - 189000) * 100) / 189000).toFixed(2), source: 'provider',
  } } } as const)
  await page.goto('/')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', sample())
  const quote = page.locator('.market-board-main [data-live-quote="demo-smsn-usdc"]')
  const number = quote.locator('[data-price-value]')
  const flow = quote.locator('number-flow-react')
  await expect(number).toHaveAttribute('data-price-value', '189500')
  await expect(number).not.toHaveAttribute('data-price-direction')
  expect(await flow.evaluate(el => el.shadowRoot?.getAnimations().length ?? 0)).toBe(0)
  // The stock leaves the head of its card once the one that moved most is known.
  await expect(page.locator('[data-home-section="domestic"] h2')).toContainText('변동 1위')
  await page.evaluate(() => document.fonts.ready)
  const unitX = requiredFixture((await quote.locator('small').boundingBox())).x
  const refresh = () => stream.send('quotes', sample())
  // Record roll animations and the price colour as they start: both last under a second, so a later
  // look at getAnimations() or the computed colour can miss them on a busy machine.
  await flow.evaluate(el => {
    const seen = window as unknown as { rolls: number; colors: string[] }
    seen.rolls = 0; seen.colors = []
    const price = el.closest('[data-price-value]')
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      if (this.getRootNode() === el.shadowRoot) seen.rolls++
      const [frames] = args
      if (this === price && Array.isArray(frames)) seen.colors.push(String(frames[0]?.color))
      return animate.apply(this, args)
    }
  })
  const rolls = () => page.evaluate(() => (window as unknown as { rolls: number }).rolls)
  const lastColor = () => page.evaluate(() => {
    const probe = document.createElement('span'); probe.style.color = (window as unknown as { colors: string[] }).colors.at(-1) ?? ''
    document.body.append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color
  })
  value = '189600'; await refresh()
  await expect(number).toHaveAttribute('data-price-direction', 'up')
  await expect(quote.getByRole('img', { name: '189,600', exact: true })).toBeVisible()
  const expectedColor = async (token: string) => number.evaluate((el, token) => {
    const probe = document.createElement('span'); probe.style.color = `var(${token})`; el.append(probe)
    const color = getComputedStyle(probe).color; probe.remove(); return color
  }, token)
  expect(await lastColor()).toBe(await expectedColor('--ob-market-up'))
  if (reduced) expect(await rolls()).toBe(0)
  else expect(await rolls()).toBeGreaterThan(0)
  await expect(number).not.toHaveAttribute('data-price-direction')
  expect(requiredFixture((await quote.locator('small').boundingBox())).x).toBeCloseTo(unitX, 0)
  value = '189400'; await refresh()
  await expect(number).toHaveAttribute('data-price-direction', 'down')
  expect(await lastColor()).toBe(await expectedColor('--ob-market-down'))
  await expect(quote.locator('.market-featured-change')).toHaveClass(/market-up/)
  await expect(number).not.toHaveAttribute('data-price-direction')
  value = '189400.1'; await refresh()
  await expect(number).toHaveAttribute('data-price-value', '189400')
  await expect(number).not.toHaveAttribute('data-price-direction')
  value = null; await refresh()
  await expect(quote.locator('[data-quote-skeleton]')).toBeVisible()
  value = '189900'; await refresh()
  await expect(number).toHaveAttribute('data-price-value', '189900')
  await expect(number).not.toHaveAttribute('data-price-direction')
  expect(errors).toEqual([])
})


test('mobile market cards colour only the changed digits, only on screen and not with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await sources(page)
  await page.clock.install()
  let value = 165000
  const stream = await controlDomesticStockStream(page)
  const sample = () => ({ SAMSUNG: { value: String(value), comparison: {
    baseline: '160000', absolute: String(value - 160000), percent: ((value - 160000) / 1600).toFixed(2), source: 'provider',
  } } } as const)
  await page.goto('/')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', sample())
  const card = page.getByRole('link', { name: '삼성전자 상세 정보', exact: true })
  const quote = card.locator('[data-live-quote]')
  const number = quote.locator('[data-price-value]')
  const flow = quote.locator('number-flow-react')
  const priceColor = () => number.evaluate(el => getComputedStyle(el).color)
  const refresh = async (next: number) => {
    value = next
    await stream.send('quotes', sample())
    await expect(number).toHaveAttribute('data-price-value', String(next))
  }

  await card.scrollIntoViewIfNeeded()
  // Phone cards never roll: the number changes at once and only the changed tail takes the direction colour.
  await expect(flow).toHaveCount(0)
  const restingColor = await priceColor()
  const changed = number.locator('[data-changed-digits]')
  const tokenColor = (token: string) => number.evaluate((el, token) => {
    const probe = document.createElement('span'); probe.style.color = `var(${token})`; el.append(probe)
    const color = getComputedStyle(probe).color; probe.remove(); return color
  }, token)
  await refresh(168000)
  await expect(number).toHaveAttribute('data-price-direction', 'up')
  await expect(changed).toHaveText('8,000')
  expect(await changed.evaluate(el => getComputedStyle(el).color)).toBe(await tokenColor('--ob-market-up'))
  expect(await priceColor()).toBe(restingColor)
  expect(await quote.locator('small').evaluate(el => getComputedStyle(el).color)).not.toBe(await tokenColor('--ob-market-up'))
  expect(await quote.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
  await expect(quote.getByRole('img', { name: '168,000', exact: true })).toBeVisible()
  await expect(quote.locator('.market-featured-change')).toContainText('+5.00%')
  // A second change inside the half second compares with the number shown just before.
  await refresh(167900)
  await expect(changed).toHaveText('7,900')
  expect(await changed.evaluate(el => getComputedStyle(el).color)).toBe(await tokenColor('--ob-market-down'))
  await expect(changed).toHaveCount(0)
  await expect(number).not.toHaveAttribute('data-price-direction')

  await page.locator('.market-featured-item').last().scrollIntoViewIfNeeded()
  await expect(card).not.toBeInViewport()
  await refresh(170000)
  await expect(changed).toHaveCount(0)
  await expect(number).not.toHaveAttribute('data-price-direction')
  await expect(quote.locator('.market-featured-change')).toContainText('+6.25%')

  await card.scrollIntoViewIfNeeded()
  await expect(quote.getByRole('img', { name: '170,000', exact: true })).toBeVisible()
  await expect(changed).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await refresh(172000)
  await expect(changed).toHaveCount(0)
  await expect(number).not.toHaveAttribute('data-price-direction')
  expect(await quote.evaluate(el => (el as HTMLElement).style.getPropertyValue('--quote-scale'))).toBe('')
})

test('PC keeps rolling on screen and stays still off screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await sources(page)
  let value = 165000
  const stream = await controlDomesticStockStream(page)
  const sample = () => ({ SAMSUNG: { value: String(value), comparison: {
    baseline: '160000', absolute: String(value - 160000), percent: ((value - 160000) / 1600).toFixed(2), source: 'provider',
  } } } as const)
  await page.goto('/')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', sample())
  const quote = page.getByRole('link', { name: '삼성전자 상세 정보', exact: true }).locator('[data-live-quote]')
  const number = quote.locator('[data-price-value]')
  const rolls = () => quote.locator('number-flow-react').evaluate(el => el.shadowRoot?.getAnimations().length ?? 0)
  const refresh = async (next: number) => { value = next; await stream.send('quotes', sample()); await expect(number).toHaveAttribute('data-price-value', String(next)) }
  await quote.scrollIntoViewIfNeeded()
  await page.waitForTimeout(100)
  await refresh(168000)
  expect(await rolls()).toBeGreaterThan(0)
  await expect(number).not.toHaveAttribute('data-price-direction')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(quote).not.toBeInViewport()
  await page.waitForTimeout(100)
  await refresh(170000)
  expect(await rolls()).toBe(0)
  await expect(number).not.toHaveAttribute('data-price-direction')
  await expect(quote.getByRole('img', { name: '170,000', exact: true })).toBeAttached()
})


test('USD without a conversion route stays skeleton and never displays native numbers as dollars', async ({ page }) => {
  const paths = await sources(page)
  await page.route(/\/reference-price\?/, route => route.fulfill({ json: { value: null, currency: 'USD', status: 'unavailable', reasons: ['CONVERSION_ROUTE_UNAVAILABLE'], asOf: null, changeBasis: { kind: 'utc_day_estimate', sessionDate: '2026-11-13' }, change: null } }))
  await page.route(/\/reference-bars\?/, route => route.fulfill({ json: { status: 'unavailable', reasons: ['CONVERSION_ROUTE_UNAVAILABLE'], nextBefore: null, barType: 'sampled_converted_reference', items: [] } }))
  await page.goto('/markets/wti-spot')
  await expect(page.locator('[data-testid="quote-price"]')).toHaveCount(0)
  await expect(page.locator('[data-chart-skeleton]')).toBeVisible()
  expect(paths.some(path => path.includes('/candles?'))).toBe(false)
})

test('a native currency response cannot masquerade as the requested USD quote', async ({ page }) => {
  await sources(page)
  await page.route(/\/reference-price\?/, route => route.fulfill({ json: { value: '123.45', currency: 'USDT', status: 'single_market', reasons: [], asOf: new Date().toISOString(), changeBasis: { kind: 'utc_day_estimate', sessionDate: '2026-11-13' }, change: { absolute: '1', percent: '1' } } }))
  await page.goto('/markets/wti-spot')
  await expect(page.locator('[data-testid="quote-price"]')).toHaveCount(0)
})

test('desktop market cards keep long prices clear of their change amounts', async ({ page }) => {
  await sources(page)
  let longValue = true
  await page.route(`${API}/instruments/**/reference-price?**`, route => route.fulfill({ json: { value: longValue ? '1234567.89' : '123.45', currency: new URL(route.request().url()).searchParams.get('currency'), status: 'single_market', reasons: [], asOf: new Date().toISOString(), changeBasis: { kind: 'utc_day_estimate', sessionDate: '2026-11-13' }, change: { absolute: longValue ? '-34567.89' : '1.23', percent: '-3.14' } } }))
  await mockDomesticStockStream(page, () => ({ SKHYNIX: {
    value: longValue ? '1234567.89' : '123.45', comparison: longValue
      ? { baseline: '1269135.78', absolute: '-34567.89', percent: '-2.72', source: 'provider' }
      : { baseline: '120', absolute: '3.45', percent: '2.88', source: 'provider' },
  } }))
  await page.goto('/')
  const card = page.getByRole('link', { name: 'SK하이닉스 상세 정보', exact: true })
  await expect(card.locator('[data-price-value]')).toHaveAttribute('data-price-value', '1234568')
  await expect(card.locator('.market-featured-change')).toHaveText('-34,568(-2.72%)')
  for (const width of [1440, 1280, 1180]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect.poll(() => page.locator('.market-board-row').evaluateAll(rows => rows.flatMap(row => {
      const id = row.getAttribute('data-market-card')
      const name = row.querySelector('.market-board-name')?.getBoundingClientRect()
      const price = row.querySelector('.market-headline-value')?.getBoundingClientRect()
      const change = row.querySelector('.market-featured-change')?.getBoundingClientRect()
      if (!name || !price || !change) return [`${id}: missing layout`]
      const issues: string[] = []
      if (name.right > price.left) issues.push(`${id}: name overlaps price`)
      if (price.right > change.left) issues.push(`${id}: price overlaps change`)
      if (change.right > row.getBoundingClientRect().right) issues.push(`${id}: change outside row`)
      return issues
    })), `row layout at ${width}px`).toEqual([])
  }
  for (const width of [1179, 1024]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect.poll(() => card.locator('.market-featured-value').evaluate(el => {
      const change = el.nextElementSibling
      if (!change) return false
      return el.getBoundingClientRect().right <= change.getBoundingClientRect().left
    })).toBe(true)
    const group = requiredFixture(await page.locator('.market-spotlight-group').first().boundingBox())
    const summary = requiredFixture(await page.locator('.market-headline-estimates').boundingBox())
    expect(summary.x + summary.width).toBeLessThanOrEqual(group.x + group.width + 1)
    // Card-local ResizeObservers settle independently after each viewport change.
    await expect.poll(() => page.locator('.market-featured-item').evaluateAll(items => items.flatMap(item => {
      const id = item.getAttribute('data-market-card')
      const price = item.querySelector('[data-price-value]')?.getBoundingClientRect()
      const changeElement = item.querySelector('.market-featured-change')
      const change = changeElement?.getBoundingClientRect()
      const row = item.querySelector('[data-live-quote]')?.getBoundingClientRect()
      if (!price || !change || !changeElement || !row) return [`${id}: missing layout`]
      const bounds = item.getBoundingClientRect()
      const issues: string[] = []
      if (price.right > change.left) issues.push(`${id}: price overlaps change`)
      if (Math.abs(price.bottom - change.bottom) >= 6) issues.push(`${id}: quote baseline`)
      if (bounds.height >= 110) issues.push(`${id}: card height`)
      if (change.right > bounds.right) issues.push(`${id}: change outside card`)
      if (Math.abs(change.right - row.right) >= 1) issues.push(`${id}: change right edge ${change.right - row.right}`)
      if (getComputedStyle(changeElement).fontSize !== '12px') issues.push(`${id}: change font size`)
      return issues
    })), `quote layout at ${width}px`).toEqual([])
  }
  longValue = false
  await page.reload()
  await expect(card.locator('[data-price-value]')).toHaveAttribute('data-price-value', '123')
  await expect.poll(() => card.locator('[data-live-quote]').evaluate(el => el.style.getPropertyValue('--quote-scale'))).toBe('1')
})

test('the stock that moved most heads its card and leaves the list, once most prices are in', async ({ page }) => {
  await sources(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  const stream = await controlDomesticStockStream(page)
  const moved = (percent: string) => ({ value: '101000', comparison: { baseline: '100000', absolute: '1000', percent, source: 'provider' } } as const)
  const none = { value: null }
  await page.goto('/')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', { SAMSUNG: moved('0.50'), SKHYNIX: moved('-4.00'), HYUNDAI: none, NAVER: none, LGELECTRONICS: none, HANMI: none, SAMSUNGEM: none })
  const card = page.locator('[data-home-section="domestic"]')
  await expect(card.locator('[data-price-value]')).toHaveCount(2)
  await page.waitForTimeout(1200)
  await expect(card.getByRole('heading')).toHaveText('국내주식')
  await expect(card.locator('.market-lead-link')).toHaveAttribute('data-market-card', 'demo-smsn-usdc')
  await stream.send('quotes', { SAMSUNG: moved('0.50'), SKHYNIX: moved('-4.00'), HYUNDAI: moved('1.00'), NAVER: moved('2.00'), LGELECTRONICS: moved('0.10'), HANMI: moved('0.20'), SAMSUNGEM: moved('0.00') })
  await expect(card.getByRole('heading')).toHaveText('국내주식변동 1위')
  await expect(card.locator('.market-lead-link')).toHaveAttribute('data-market-card', 'demo-sk-hynix')
  await expect(card.locator('[data-market-card="demo-sk-hynix"]')).toHaveCount(1)
  await expect(card.locator('[data-market-card]')).toHaveCount(7)
})

test('the day lines stay through a failed read and are asked for again', async ({ page }) => {
  await sources(page)
  await page.clock.install()
  await page.setViewportSize({ width: 1440, height: 1000 })
  const line = (from: number) => Array.from({ length: 24 }, (_, index) => String(from + index % 5))
  let reads = 0
  await page.route('**/api/v1/market-display/day-lines', route => {
    reads += 1
    if (reads === 1 || reads === 3) return route.fulfill({ status: 500, json: {} })
    const lines = { 'binance:SKHYNIXUSDT': line(100), ...(reads > 3 && { 'binance:NAVERUSDT': line(200) }) }
    return route.fulfill({ json: { asOf: new Date().toISOString(), stepMinutes: 60, lines } })
  })
  await page.goto('/')
  const drawn = page.locator('[data-home-section="domestic"] polyline')
  await expect.poll(() => reads).toBe(1)
  await expect(drawn).toHaveCount(0)
  await page.clock.runFor(76_000)
  await expect(drawn).toHaveCount(1)
  await page.clock.runFor(76_000)
  await expect.poll(() => reads).toBe(3)
  await expect(drawn).toHaveCount(1)
  await page.clock.runFor(76_000)
  await expect(drawn).toHaveCount(2)
  expect(reads).toBe(4)
})

test('a desktop card refits when its change amount arrives after the price', async ({ page }) => {
  await sources(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  const stream = await controlDomesticStockStream(page)
  await page.goto('/')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', { SKHYNIX: { value: '1234567.89' } })
  const card = page.getByRole('link', { name: 'SK하이닉스 상세 정보', exact: true })
  await expect(card.locator('[data-price-value]')).toHaveAttribute('data-price-value', '1234568')
  await expect(card.locator('.market-featured-change')).toHaveCount(0)
  await stream.send('quotes', { SKHYNIX: { value: '1234567.89', comparison: {
    baseline: '1269135.78', absolute: '-34567.89', percent: '-2.72', source: 'provider',
  } } })
  await expect(card.locator('.market-featured-change')).toHaveText('-34,568(-2.72%)')
  await expect.poll(() => card.evaluate(item => {
    const price = item.querySelector('[data-price-value]')?.getBoundingClientRect()
    const change = item.querySelector('.market-featured-change')?.getBoundingClientRect()
    const bounds = item.getBoundingClientRect()
    if (!price || !change) return 'missing layout'
    if (price.right > change.left) return 'price overlaps change'
    if (change.right > bounds.right) return 'change outside card'
    return 'fits'
  })).toBe('fits')
})

test('domestic snapshot keeps only unexpired quotes on transient failures and clears explicit unavailability', async ({ page }) => {
  await sources(page)
  await page.clock.install()
  let status = 200
  let naverValue: string | null = '165000'
  const snapshot = await mockDomesticStocks(page, now => status !== 200 ? status
    : { NAVER: { value: naverValue, expiresAt: now + 30000 }, ...(naverValue === null && { LGELECTRONICS: { value: null } }) })
  await page.goto('/')
  const card = (id: string) => page.locator(`[data-live-quote="${id}"]`).first()
  const naver = card('demo-naver'), lg = card('lg-electronics')
  await expect(naver).toHaveAttribute('data-live-status', 'single_market')
  status = 503
  const before = snapshot.reads
  await page.clock.fastForward(4100)
  await expect.poll(() => snapshot.reads).toBeGreaterThan(before)
  // A failed read keeps the unexpired row unchanged.
  await expect(naver).toHaveAttribute('data-live-status', 'single_market')
  await expect(naver.locator('[data-price-value]')).toHaveAttribute('data-price-value', '165000')
  await page.clock.fastForward(27_000)
  await expect(naver.locator('[data-quote-skeleton]')).toBeVisible()
  status = 200
  await page.clock.fastForward(31_000)
  await expect(naver).toHaveAttribute('data-live-status', 'single_market')
  naverValue = null
  await page.clock.fastForward(4100)
  await expect(naver.locator('[data-quote-skeleton]')).toBeVisible()
  await expect(lg.locator('[data-quote-skeleton]')).toBeVisible()
})

test('domestic market fills all seven stocks from the list view without polling', async ({ page }) => {
  await sources(page)
  let reads = 0
  await mockDomesticStocks(page, () => {
    reads++
    return {}
  })
  await mockDomesticStockStream(page, () => ({
    SAMSUNG: { value: '165000', comparison: { baseline: '160000', absolute: '5000', percent: '3.13', source: 'manual' } },
    SKHYNIX: { value: '1045000', comparison: { baseline: '1050000', absolute: '-5000', percent: '-0.48', source: 'provider' } },
    NAVER: { value: '189000' },
    HYUNDAI: { value: '270000', comparison: { baseline: '270000', absolute: '0', percent: '0.00', source: 'provider' } },
  }))
  await page.goto('/')
  const card = (id: string) => page.locator(`[data-live-quote="${id}"]`).first()
  await expect(card('demo-smsn-usdc')).toContainText('+3.13%')
  await expect(card('demo-sk-hynix')).toContainText('-0.48%')
  await expect(card('demo-sk-hynix')).toHaveAttribute('data-live-status', 'single_market')
  await expect(card('demo-sk-hynix')).not.toContainText('지연')
  await expect(card('demo-hyundai')).toContainText('0.00%')
  await expect(card('demo-naver').locator('[data-price-value]')).toHaveAttribute('data-price-value', '189000')
  await expect(card('demo-naver')).not.toContainText('%')
  for (const id of ['lg-electronics', 'hanmi-semiconductor', 'samsung-electro-mechanics']) {
    await expect(card(id)).toContainText('+2.88%')
    await expect(page.locator(`a[href="/markets/${id}"]`).first()).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'SOXS 상세 정보' })).toHaveAttribute('href', '/markets/soxs')
  for (const [id, symbol] of [['tqqq', 'TQQQ'], ['sqqq', 'SQQQ']]) {
    await expect(page.getByRole('link', { name: `${symbol} 상세 정보` })).toHaveAttribute('href', `/markets/${id}`)
    await expect(card(id)).toBeVisible()
  }
  expect(reads).toBe(0)
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Rates by Exchangerate.dev' })).toHaveCount(1)
})

test('unified domestic list shares one connection and applies only changed quote rows', async ({ page }) => {
  await sources(page)
  const stream = await controlDomesticKrwStream(page)
  const loadLegacy: string[] = []
  page.on('request', request => {
    if (/\/market-view\/domestic-stocks(?:-stream)?$/.test(new URL(request.url()).pathname)) loadLegacy.push(request.url())
  })
  await page.goto('/')
  await expect.poll(stream.requests).toEqual([''])
  const now = await page.evaluate(() => Date.now())
  const symbols = ['SAMSUNG', 'SKHYNIX', 'HYUNDAI', 'NAVER', 'LGELECTRONICS', 'HANMI', 'SAMSUNGEM']
  const hyperliquidSymbols = { SAMSUNG: 'SMSN', SKHYNIX: 'SKHX', HYUNDAI: 'HYUNDAI' } as Record<string, string>
  const hyundaiIndex = symbols.indexOf('HYUNDAI')
  const items = symbols.map((key, i) => ({
    instrumentId: `binance:${key}USDT`, sourceInstrument: hyperliquidSymbols[key] ? 'hyperliquid:xyz:' + hyperliquidSymbols[key] : `binance:${key}USDT`,
    state: 'available', value: String(170000 + i * 1000),
    asOf: new Date(now - 300).toISOString(), expiresAt: new Date(now + 29000).toISOString(), fxObservedAt: new Date(now - 3000).toISOString(),
  }))
  await stream.send('snapshot', { items })
  const naver = page.locator('[data-live-quote="demo-naver"]').first()
  const hyundai = page.locator('[data-live-quote="demo-hyundai"]').first()
  await expect(naver.locator('[data-price-value]')).toHaveAttribute('data-price-value', '173000')
  await expect(hyundai.locator('[data-price-value]')).toHaveAttribute('data-price-value', '172000')
  await stream.send('quotes', { items: [{ ...items[hyundaiIndex], value: '172500',
    closesAt: new Date(now - 86_400_000).toISOString(), baselineKrw: '170000',
    absolute: '2500', percent: '1.47', basisFxSource: 'provider',
  }] })
  await expect(hyundai).toContainText('+1.47%')
  await expect(naver.locator('[data-price-value]')).toHaveAttribute('data-price-value', '173000')
  const retry = { fxStatus: 'retrying', nextRetryAt: new Date(now + 60000).toISOString() }
  const delayed = { ...items[hyundaiIndex], state: 'delayed', value: '172500',
    closesAt: new Date(now - 86_400_000).toISOString(), baselineKrw: '170000',
    absolute: '2500', percent: '1.47', basisFxSource: 'provider' }
  await stream.send('quotes', { items: [{ ...delayed, ...retry }] })
  await expect(hyundai).toHaveAttribute('data-live-status', 'delayed')
  await expect(hyundai).toContainText('+1.47%')
  await expect(hyundai).not.toContainText(/환율 재시[도작]|lastKnown|retrying/i)
  await stream.send('quotes', { items: [{ instrumentId: delayed.instrumentId, sourceInstrument: delayed.sourceInstrument,
    state: 'unavailable', ...retry, lastKnown: { ...delayed, usage: 'display_only' } }] })
  await expect(hyundai).toHaveAttribute('data-live-status', 'unavailable')
  await expect(hyundai.locator('[data-price-value]')).toHaveCount(0)
  await expect(hyundai).not.toContainText(/%|환율 재시[도작]|마지막 확인 가격|lastKnown|retrying/i)
  await stream.send('quotes', { items: [{ ...items[hyundaiIndex], value: '172501' }] })
  await expect(hyundai.locator('[data-price-value]')).toHaveAttribute('data-price-value', '172501')
  await expect(hyundai).not.toContainText('%')
  expect(loadLegacy).toEqual([])
  await stream.close()
  await expect.poll(stream.connections, { timeout: 5500 }).toBe(2)
  await expect.poll(stream.requests).toEqual([''])
  await expect(naver.locator('[data-price-value]')).toHaveAttribute('data-price-value', '173000')
  expect(loadLegacy).toEqual([])
  await stream.send('snapshot', { items })
  await expect(naver.locator('[data-price-value]')).toHaveAttribute('data-price-value', '173000')
})

test('Samsung price line follows the selected candle open while the header stays above the session close', async ({ page }) => {
  await sources(page)
  const now = Date.parse('2026-11-25T07:02:30Z')
  await page.clock.setFixedTime(now)
  const stream = await controlDomesticKrwStream(page)
  const send = (event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => stream.send(event, packet, 'binance:SAMSUNGUSDT')
  // Observe the color actually sent to the canvas for the dashed price line.
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.setLineDash
    CanvasRenderingContext2D.prototype.setLineDash = function (pattern) {
      if (pattern.length === 2 && pattern.every(segment => segment === 2 * this.lineWidth)) {
        this.canvas.dataset.dashColor = String(this.strokeStyle)
      }
      original.call(this, pattern)
    }
  })
  await page.goto('/markets/demo-smsn-usdc')
  await expect.poll(stream.requests).toEqual(['?' + new URLSearchParams({ instrument: 'binance:SAMSUNGUSDT' })])
  const source = 'hyperliquid:xyz:SMSN', minute = Math.floor(now / 60000) * 60
  const row = { instrumentId: 'binance:SAMSUNGUSDT', sourceInstrument: source, state: 'available',
    value: '172000', asOf: new Date(now).toISOString(), expiresAt: new Date(now + 29000).toISOString(),
    fxObservedAt: new Date(now - 1000).toISOString(), closesAt: new Date(now - 86400000).toISOString(),
    baselineKrw: '170000', absolute: '2000', percent: '1.18', basisFxSource: 'provider' }
  await send('snapshot', { items: [row], bars: { [source]: [
    [minute - 60, 171000, 173000, 171000, 173000], [minute, 173000, 174000, 172000, 172000],
  ] } })
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const dash = (color: string) => chart.locator(`canvas[data-dash-color="${color}"]`).first()
  await expect(page.getByTestId('quote-change')).toContainText('+1.18%')
  await expect(dash('#3182f6')).toBeVisible()
  await chart.getByRole('combobox', { name: '봉 주기' }).selectOption('5m')
  await expect(dash('#f04452')).toBeVisible()
  await chart.getByRole('combobox', { name: '봉 주기' }).selectOption('1m')
  await expect(dash('#3182f6')).toBeVisible()
  await send('quotes', { items: [{ ...row, value: '173000', absolute: '3000', percent: '1.76' }] })
  await expect(dash('#727985')).toBeVisible()
})

test('domestic last display survives expiry and reconnect, and stops on withdrawal', async ({ page }) => {
  await sources(page)
  await page.clock.install()
  const stream = await controlDomesticKrwStream(page)
  const send = (event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => stream.send(event, packet, 'binance:HYUNDAIUSDT')
  await page.goto('/markets/demo-hyundai')
  await expect.poll(stream.requests).toEqual(['?' + new URLSearchParams({ instrument: 'binance:HYUNDAIUSDT' })])
  const now = await page.evaluate(() => Date.now())
  const source = 'hyperliquid:xyz:HYUNDAI'
  const identity = { instrumentId: 'binance:HYUNDAIUSDT', sourceInstrument: source }
  const lastDisplay = { usage: 'display_only', value: '272330', asOf: new Date(now - 86_400_000).toISOString(),
    fxObservedAt: new Date(now - 86_401_000).toISOString(), fxSource: 'open_exchange_rates' }
  const held = { ...identity, state: 'unavailable', lastDisplay }
  const bars = { [source]: [] }
  await send('snapshot', { items: [held], bars })
  const price = page.getByTestId('quote-price')
  await expect.poll(() => quotePriceText(price)).toBe('272,330원')
  await expect(price).toHaveAttribute('data-delayed-as-of', lastDisplay.asOf)
  const guideButton = page.getByRole('button', { name: '가격 안내', exact: true })
  await guideButton.click()
  await expect(page.getByRole('dialog', { name: '추정가 안내' })).not.toContainText('환율 게시')
  await page.keyboard.press('Escape')
  await send('quotes', { items: [{ ...held, displayInvalidated: true }] })
  await expect(price).toHaveCount(0)
  await send('quotes', { items: [], bars })
  await expect(price).toHaveCount(0)
  const fresh = { ...identity, state: 'available', value: '272450', asOf: new Date(now).toISOString(),
    fxObservedAt: new Date(now - 4000).toISOString(), expiresAt: new Date(now + 5000).toISOString() }
  await send('quotes', { items: [fresh] })
  await expect.poll(() => quotePriceText(price)).toBe('272,450원')
  await stream.close()
  await page.clock.fastForward(6200)
  await expect(price).toHaveAttribute('data-delayed-as-of', fresh.asOf)
  await expect.poll(() => quotePriceText(price)).toBe('272,450원')
  await expect.poll(stream.connections).toBe(2)
  await expect.poll(stream.requests).toEqual(['?' + new URLSearchParams({ instrument: 'binance:HYUNDAIUSDT' })])
  await send('snapshot', { items: [{ ...identity, state: 'unavailable', displayInvalidated: true }], bars })
  await expect(price).toHaveCount(0)
})

test('hourly close uses the matching OXR publication and falls back to the legacy close', async ({ page }) => {
  await sources(page)
  const stream = await controlDomesticKrwStream(page)
  const send = (event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => stream.send(event, packet, 'binance:SKHYNIXUSDT')
  await page.goto('/markets/demo-sk-hynix')
  await expect.poll(stream.requests).toEqual(['?' + new URLSearchParams({ instrument: 'binance:SKHYNIXUSDT' })])
  const now = await page.evaluate(() => Date.now())
  const iso = (ms: number) => new Date(now + ms).toISOString()
  const source = 'hyperliquid:xyz:SKHX'
  const price = { instrumentId: 'binance:SKHYNIXUSDT', sourceInstrument: source, state: 'delayed', value: '137500',
    asOf: iso(-100), expiresAt: iso(28000), fxObservedAt: iso(-1800000), fxSource: 'open_exchange_rates', fxTimeKind: 'published_at' }
  const legacy = { closesAt: iso(-86400000), baselineKrw: '125000', absolute: '12500', percent: '10.00', basisFxSource: 'provider' }
  const hourly = { closesAt: iso(-500), baselineKrw: '137500', absolute: '0', percent: '0.00',
    basisFxSource: 'provider', fxSource: 'open_exchange_rates', fxPublishedAt: price.fxObservedAt }
  const quote = page.getByTestId('quote-price'), change = page.getByTestId('quote-change')
  await send('snapshot', { items: [{ ...price, ...legacy }], bars: { [source]: [] } })
  await expect(change).toContainText('+10.00%')
  for (const invalid of [{ fxPublishedAt: price.fxObservedAt.replace('Z', '001Z') },
    { closesAt: iso(0) }, { basisFxSource: 'manual' }, { percent: 0 }]) {
    await send('quotes', { items: [{ ...price, ...legacy, hourlyComparison: hourly }] })
    await expect(change).toContainText('0.00%')
    await expect(change).not.toContainText('10.00%')
    await send('quotes', { items: [{ ...price, ...legacy, hourlyComparison: { ...hourly, ...invalid } }] })
    await expect(change).toContainText('+10.00%')
  }
  await send('quotes', { items: [{ ...price, hourlyComparison: hourly }] })
  await expect(change).toContainText('0.00%')
  await expect.poll(() => quotePriceText(quote)).toBe('137,500원')
  await send('quotes', { items: [{ ...price, ...legacy, fxObservedAt: iso(-50), hourlyComparison: hourly }] })
  await expect(change).toContainText('+10.00%')
})

test('domestic detail switches FX attribution and its timestamp with the displayed price', async ({ page }) => {
  await sources(page)
  const stream = await controlDomesticKrwStream(page)
  const send = (event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => stream.send(event, packet, 'binance:SKHYNIXUSDT')
  await page.goto('/markets/demo-sk-hynix')
  await expect.poll(stream.requests).toEqual(['?' + new URLSearchParams({ instrument: 'binance:SKHYNIXUSDT' })])
  const now = await page.evaluate(() => Date.now())
  const source = 'hyperliquid:xyz:SKHX'
  const row = {
    instrumentId: 'binance:SKHYNIXUSDT', sourceInstrument: source, state: 'available', value: '170000',
    asOf: new Date(now - 300).toISOString(), expiresAt: new Date(now + 29000).toISOString(),
    fxObservedAt: new Date(now - 3000).toISOString(),
  }
  await send('snapshot', { items: [row], bars: { [source]: [] }, dailyBars: { [source]: [] } })
  const price = page.getByTestId('quote-price')
  await expect.poll(() => quotePriceText(price)).toBe('170,000원')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).not.toContainText('원화 추정가 산식')
  await expect(guide.locator('p')).toHaveCount(2)
  const hourly = { ...row, state: 'delayed', value: '171000', fxSource: 'open_exchange_rates',
    fxTimeKind: 'published_at', fxObservedAt: new Date(now - 3600000).toISOString() }
  await send('quotes', { items: [hourly] })
  await expect.poll(() => quotePriceText(price)).toBe('171,000원')
  await page.getByRole('dialog', { name: '추정가 안내' }).getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  const context = page.getByRole('region', { name: 'SK하이닉스 가격 기준' })
  await expect(context.getByRole('link', { name: /Open Exchange Rates · 시간당/ })).toHaveAttribute('href', 'https://openexchangerates.org/')
  await expect(context).toContainText('환율 게시')
  await expect(page.getByText('국내 주식 과거 차트', { exact: true })).toBeVisible()
  await expect(page.getByText(/Arena 선물/)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open Exchange Rates 시간당 USD/KRW', exact: true })).toBeVisible()
})

test('domestic minute history matches confirmed volume by timestamp and omits incomplete totals', () => {
  const start = 1_800_000
  const bars = [0, 60, 120].map(delta => [start + delta, 10, 10, 10, 10])
  const page = { instrument: 'binance:NAVERUSDT', currency: 'KRW', interval: '1m', approximate: [], bars, nextBefore: null }
  const read = (volumes: unknown) => requiredFixture(parseDomesticMinutePage({ ...page, volumes }, page.instrument, start + 180)).bars
  const full = read([[start + 120, 1.5], [start, 0], [start + 60, 2]])
  expect(full.map(bar => bar.volume)).toEqual([0, 2, 1.5])
  expect(aggregateDomesticMinutes(full, '3m')[0].volume).toBe(3.5)
  expect(aggregateDomesticMinutes([full[0], full[2]], '3m')[0].volume).toBeUndefined()
  expect(aggregateDomesticMinutes(read([[start, 3]]), '3m')[0].volume).toBeUndefined()
  for (const volumes of [undefined, [[start, -1]], [[start, 1], [start, 2]], [[start - 60, 2]]]) {
    expect(read(volumes).map(bar => bar.volume)).toEqual([undefined, undefined, undefined])
  }
})

test('unified domestic detail keeps Binance minutes separate and applies bar-only updates', async ({ page }) => {
  const requested = await sources(page)
  const now = Date.parse('2026-11-25T07:00:00Z')
  await page.clock.install({ time: now })
  const stream = await controlDomesticKrwStream(page)
  const send = (event: 'snapshot' | 'quotes', packet: Record<string, unknown>) => stream.send(event, packet, 'binance:NAVERUSDT')
  const source = 'binance:NAVERUSDT', open = now / 1000
  const row = {
    instrumentId: source, sourceInstrument: source, state: 'available', value: '170000',
    asOf: new Date(now - 200).toISOString(), expiresAt: new Date(now + 29000).toISOString(),
    fxObservedAt: new Date(now - 4000).toISOString(),
  }
  const historyReads: number[] = []
  await page.route('**/market-view/domestic-krw-minute-bars?**', route => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('instrument')).toBe(source)
    const before = Number(params.get('before'))
    historyReads.push(before)
    return route.fulfill({ json: { instrument: source, currency: 'KRW', interval: '1m',
      bars: [[before - 60, 165000, 167000, 164000, 166000]], approximate: [], nextBefore: null } })
  })
  await page.goto('/markets/demo-naver')
  const search = '?' + new URLSearchParams({ instrument: source })
  await expect.poll(stream.requests).toEqual([search])
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const close = chart.locator('.candle-legend b').last()
  await send('snapshot', { items: [row],
    bars: { [source]: [[open - 60, 165000, 168000, 164000, 167000], [open, 168000, 170000, 168000, 170000]] },
    approximate: { [source]: [] }, dailyBars: { [source]: [] } })
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('170,000원')
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(chart).toHaveAttribute('data-volume', 'false')
  const closed = { items: [], bars: { [source]: [[open - 60, 165000, 168000, 164000, 167000]] } }
  await send('quotes', { ...closed, volumes: { [source]: [[open - 60, 0]] } })
  await expect(chart).toHaveAttribute('data-volume', 'true')
  await expect(chart.locator('.candle-volume-note strong')).toHaveText('0')
  await send('quotes', closed)
  await expect(chart).toHaveAttribute('data-volume', 'false')
  await send('quotes', { items: [], bars: { [source]: [[open, 168000, 171000, 168000, 171000]] } })
  await expect(close).toHaveText('171,000')
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('170,000원')
  expect(historyReads).toEqual([])
  expect(requested.filter(path => path.includes('/reference-bars?'))).toEqual([])
  await chart.getByRole('group', { name: /가격과 거래량 차트/ }).press('Home')
  await expect(chart).toHaveAttribute('data-bars', '3')
  expect(historyReads).toEqual([open - 60])
  await stream.close()
  await expect.poll(stream.connections, { timeout: 5500 }).toBe(2)
  await expect.poll(stream.requests).toEqual([search])
  await send('snapshot', { items: [row],
    bars: { [source]: [[open, 168000, 171000, 168000, 169000]] }, approximate: { [source]: [] } })
  await expect(chart).toHaveAttribute('data-bars', '3')
  await chart.getByRole('group', { name: /가격과 거래량 차트/ }).press('End')
  await expect(close).toHaveText('169,000')
  await chart.getByRole('button', { name: '일', exact: true }).click()
  await expect(close).toHaveText('123')
  expect(requested.filter(path => path.includes('/reference-bars?')).every(path => path.includes('interval=1d'))).toBe(true)
})

test('domestic detail shows the market formula and close source, and keeps stored chart bars separate', async ({ page }) => {
  await sources(page)
  let stock: StockFixture = { value: '165000', comparison: { baseline: '160000', absolute: '5000', percent: '3.13', source: 'manual' } }
  await page.clock.install()
  await mockDomesticStocks(page, () => ({ NAVER: stock }))
  await page.goto('/markets/demo-naver')
  const ohlc = page.locator('.candle-chart .candle-legend b').nth(3)
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('165,000원')
  await expect(page.getByTestId('quote-absolute')).toHaveText('+5,000')
  await expect(page.getByTestId('quote-change')).toHaveText('(+3.13%)')
  await expect(ohlc).toHaveText('123')
  await expect(page.locator('.candle-chart').getByText('원화', { exact: true })).toBeVisible()
  await expect(page.getByText(/과거 차트.*업비트/)).toHaveCount(0)
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('region', { name: '국내 주식 가격 근거' })
  await expect(guide).toContainText('Exchangerate.dev')
  await expect(guide).not.toContainText('업비트')
  await expect(guide).toContainText('수동')
  stock = { value: '164500' }
  await page.clock.fastForward(20100)
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('164,500원')
  await expect(page.getByTestId('quote-absolute')).toHaveCount(0)
  await expect(page.getByTestId('quote-change')).toHaveCount(0)
  await expect(guide).not.toContainText('수동')
  await expect(ohlc).toHaveText('123')
})

test('domestic chart marks the live price separately from the stored candle at every viewport width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (['172,860', '172,811', '174,968'].includes(text)) this.canvas.dataset.priceLabel = text
      fillText.call(this, text, ...args)
    }
  })
  await sources(page)
  await page.clock.install()
  let value = '172860.4999999999999999'
  await mockDomesticStocks(page, () => ({ NAVER: { value } }))
  await page.route(`${API}/instruments/**/reference-bars?**`, route => route.fulfill({ json: {
    status: 'available', reasons: [], barType: 'sampled_converted_reference', nextBefore: null,
    items: [{ openTime: '2026-11-24T12:00:00Z', open: '174500', high: '175150', low: '174400', close: '174968' }],
  } }))
  await page.goto('/markets/demo-naver')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const price = page.getByTestId('quote-price')
  const close = chart.locator('.candle-legend b').last()
  const label = (text: string) => chart.locator(`canvas[data-price-label="${text}"]`)

  await expect.poll(() => quotePriceText(price)).toBe('172,860원')
  await expect(close).toHaveText('174,968')
  await expect(label('172,860')).toBeVisible()
  await expect(label('174,968')).toHaveCount(0)

  value = '172811'
  await page.clock.fastForward(20100)
  await expect.poll(() => quotePriceText(price)).toBe('172,811원')
  await expect(label('172,811')).toBeVisible()
  await expect(label('172,860')).toHaveCount(0)
  await expect(close).toHaveText('174,968')

  for (const width of [844, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await page.reload()
    await expect.poll(() => quotePriceText(price)).toBe('172,811원')
    await expect(label('172,811')).toBeVisible()
    await expect(label('174,968')).toHaveCount(0)
    await expect(close).toHaveText('174,968')
  }
})

test('domestic row expires on its own deadline and never falls back to available legacy KRW', async ({ page }) => {
  await sources(page)
  await page.clock.install()
  // Later reads of the 4-second poll still carry the first row and its deadline.
  let deadline: number | undefined
  await mockDomesticStocks(page, now => {
    deadline ??= now + 4000
    return { NAVER: { value: '155000', state: 'delayed', observedAt: deadline - 69000, expiresAt: deadline } }
  })
  await page.goto('/markets/demo-naver')
  const price = page.getByTestId('quote-price')
  await expect.poll(() => quotePriceText(price)).toBe('155,000원')
  await expect(page.locator('.detail-price-row')).not.toContainText('지연')
  await page.clock.fastForward(4500)
  await expect(price).toHaveCount(0)
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
})

test('domestic display replaces reconnect snapshots, merges minute updates and marks an expired quote delayed', async ({ page }) => {
  const paths = await sources(page)
  const time = Date.parse('2026-11-25T06:00:00Z')
  await page.clock.install({ time })
  const stream = await controlDomesticStockStream(page)
  const snapshot = await mockDomesticStocks(page)
  await page.goto('/markets/demo-sk-hynix')
  await expect.poll(stream.connections).toBe(1)
  const price = page.getByTestId('quote-price')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const close = chart.locator('.candle-legend b').last()
  const bars = (...closes: number[]) => ({
    'hyperliquid:xyz:SKHX': closes.map((value, index) => [time / 1000 - (closes.length - 1 - index) * 60, value, value, value, value]),
  })
  await stream.send('snapshot', { SKHYNIX: { value: '170000', comparison: {
    baseline: '160000', absolute: '10000', percent: '6.25', source: 'provider',
  } } }, bars(167000, 168000))
  await expect.poll(() => quotePriceText(price)).toBe('170,000원')
  await expect(page.getByTestId('quote-change')).toHaveText('(+6.25%)')
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(close).toHaveText('168,000')
  await stream.send('quotes', { SKHYNIX: { value: '170001', expiresAt: time + 9500 } }, bars(169000))
  await expect.poll(() => quotePriceText(price)).toBe('170,001원')
  await expect(page.getByTestId('quote-change')).toHaveCount(0)
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(close).toHaveText('169,000')
  await stream.close()
  await expect.poll(() => quotePriceText(price)).toBe('170,001원')
  await expect.poll(stream.connections, { timeout: 5500 }).toBe(2)
  await expect(price).not.toHaveAttribute('data-delayed-as-of')
  await page.clock.fastForward(10_000)
  // An expired price stays as the last display, marked delayed, until the server withdraws it.
  await expect(price).toHaveAttribute('data-delayed-as-of')
  await expect.poll(() => quotePriceText(price)).toBe('170,001원')
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(close).toHaveText('169,000')
  await stream.send('snapshot', { SKHYNIX: { value: '175000' } }, bars(173000))
  await expect.poll(() => quotePriceText(price)).toBe('175,000원')
  await expect(chart).toHaveAttribute('data-bars', '1')
  await expect(close).toHaveText('173,000')
  expect(snapshot.reads).toBe(0)
  expect(paths.filter(path => path.includes('SKHYNIXUSDT'))).toEqual([])
})

test('domestic minute history loads on left navigation and keeps the viewport after reconnect', async ({ page }) => {
  await sources(page)
  const time = Date.parse('2026-11-25T06:00:00Z')
  await page.clock.install({ time })
  const stream = await controlDomesticStockStream(page)
  const instrument = 'hyperliquid:xyz:SKHX'
  const latest = time / 1000
  const row = (stamp: number) => [stamp, 125, 130, 123, 126]
  const first = latest - 119 * 60
  const live = Array.from({ length: 120 }, (_, i) => row(first + i * 60))
  const reads: number[] = []
  await page.route('**/market-view/domestic-krw-minute-bars?**', route => {
    const query = new URL(route.request().url()).searchParams
    expect(query.get('instrument')).toBe(instrument)
    const before = Number(query.get('before'))
    reads.push(before)
    if (reads.length === 2) return route.fulfill({ status: 429, headers: { 'Retry-After': '10' }, body: '' })
    const nextBefore = before === first ? first - 120 * 60 : null
    const bars = nextBefore ? Array.from({ length: 120 }, (_, i) => row(nextBefore + i * 60)) : [row(before - 60)]
    return route.fulfill({ json: { instrument, currency: 'KRW', interval: '1m', bars, approximate: [bars[0][0]], nextBefore } })
  })
  await page.goto('/markets/demo-sk-hynix')
  await expect.poll(stream.connections).toBe(1)
  await stream.send('snapshot', {}, { [instrument]: live }, {})
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const canvas = chart.getByRole('group', { name: /가격과 거래량 차트/ })
  const note = page.getByText('일부 과거 분봉은 일별 환율로 환산한 추정값입니다.', { exact: true })
  await expect(chart).toHaveAttribute('data-bars', '120')
  expect(reads).toEqual([])
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(note).toHaveCount(0)
  await page.keyboard.press('Escape')
  await stream.send('quotes', {}, { [instrument]: live.slice(-1) }, { [instrument]: [latest] })
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(note).toHaveCount(0)
  await page.keyboard.press('Escape')
  await canvas.press('Home')
  await expect(chart).toHaveAttribute('data-bars', '240')
  expect(reads).toEqual([first])
  const visibleFrom = await chart.getAttribute('data-visible-from')
  await stream.close()
  await expect.poll(stream.connections, { timeout: 5500 }).toBe(2)
  await stream.send('snapshot', {}, { [instrument]: live.slice(2) }, {})
  await expect(chart).toHaveAttribute('data-bars', '240')
  await expect(chart).toHaveAttribute('data-visible-from', requiredFixture(visibleFrom))
  expect(reads).toEqual([first])
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(note).toHaveCount(0)
  await page.keyboard.press('Escape')
  await canvas.press('Home')
  await expect(page.getByText('이전 차트를 불러오지 못했습니다.', { exact: false })).toBeVisible()
  await canvas.press('End')
  await page.clock.runFor(100)
  await canvas.press('Home')
  await page.clock.runFor(100)
  expect(reads).toEqual([first, first - 120 * 60])
  await page.clock.fastForward(10_001)
  await canvas.press('End')
  await page.clock.runFor(100)
  await canvas.press('Home')
  await expect(chart).toHaveAttribute('data-bars', '241')
  expect(reads).toEqual([first, first - 120 * 60, first - 120 * 60])
  await canvas.press('Home')
  expect(reads).toHaveLength(3)
})

/** One of the three moving stocks before (Hyperliquid) and after (Binance) the server changes its source. */
function movingRow(now: number, key: 'SAMSUNG' | 'SKHYNIX' | 'HYUNDAI', moved: boolean, value: string, more: Record<string, unknown> = {}) {
  const iso = (ms: number) => new Date(now + ms).toISOString(), coin = { SAMSUNG: 'SMSN', SKHYNIX: 'SKHX', HYUNDAI: 'HYUNDAI' }[key]
  const fxObservedAt = iso(-1_800_000)
  return { instrumentId: `binance:${key}USDT`, sourceInstrument: moved ? `binance:${key}USDT` : `hyperliquid:xyz:${coin}`, state: 'delayed', value,
    asOf: iso(-100), expiresAt: iso(120_000), fxObservedAt, fxSource: 'open_exchange_rates', fxTimeKind: 'published_at',
    hourlyComparison: { closesAt: iso(-500), baselineKrw: '180000', absolute: '1800', percent: moved ? '1.00' : '2.00',
      basisFxSource: 'provider', fxSource: 'open_exchange_rates', fxPublishedAt: fxObservedAt }, ...more }
}

test('the list takes either source of the three moving stocks and still refuses any other name', async ({ page }) => {
  await sources(page)
  const stream = await controlDomesticKrwStream(page)
  await page.goto('/')
  await expect.poll(stream.requests).toEqual([''])
  const now = await page.evaluate(() => Date.now())
  const others = ['NAVER', 'LGELECTRONICS', 'HANMI', 'SAMSUNGEM'].map(key => ({ instrumentId: `binance:${key}USDT`, sourceInstrument: `binance:${key}USDT`, state: 'unavailable' }))
  const three = (moved: boolean, value: string) => (['SAMSUNG', 'SKHYNIX', 'HYUNDAI'] as const).map(key => movingRow(now, key, moved, value))
  const price = (id: string) => page.locator(`[data-live-quote="${id}"]`).first().locator('[data-price-value]')
  await stream.send('snapshot', { items: [...three(false, '182000'), ...others] })
  await expect(price('demo-smsn-usdc')).toHaveAttribute('data-price-value', '182000')
  // The source moves while the page stays open; no reconnection is needed for the list.
  await stream.send('quotes', { items: three(true, '181000') })
  for (const id of ['demo-smsn-usdc', 'demo-sk-hynix', 'demo-hyundai']) {
    await expect(price(id)).toHaveAttribute('data-price-value', '181000')
    await expect(page.locator(`[data-live-quote="${id}"]`).first()).toContainText('+1.00%')
  }
  expect(stream.connections()).toBe(1)
  for (const sourceInstrument of ['hyperliquid:xyz:SKHX', 'binance:NAVERUSDT', 'binance:SAMSUNGUSDC']) {
    await page.reload()
    await expect.poll(stream.requests).toEqual([''])
    await stream.send('snapshot', { items: [...three(true, '183000').map((row, i) => i ? row : { ...row, sourceInstrument }), ...others] })
    await page.waitForTimeout(300)
    await expect(price('demo-hyundai')).toHaveCount(0)
  }
})

test('an open detail page moves to the new source without joining bars of the two contracts', async ({ page }) => {
  await sources(page)
  const day = Date.UTC(2026, 10, 25) / 1000, time = Date.parse('2026-11-25T06:00:00Z'), minute = time / 1000
  await page.clock.install({ time })
  const stream = await controlDomesticKrwStream(page)
  const id = 'binance:SAMSUNGUSDT', earlier = 'hyperliquid:xyz:SMSN'
  const packet = async (moved: boolean, closes: number[]) => {
    const source = moved ? id : earlier
    return { items: [movingRow(await page.evaluate(() => Date.now()), 'SAMSUNG', moved, String(closes.at(-1)))],
      bars: { [source]: closes.map((close, i) => [minute - (closes.length - 1 - i) * 60, close, close, close, close]) },
      dailyBars: { [source]: [[day, 180000, 190000, 170000, closes.at(-1)]] } }
  }
  const reads: string[] = []
  await page.route('**/market-view/domestic-krw-minute-bars?**', route => {
    const query = new URL(route.request().url()).searchParams, instrument = requiredFixture(query.get('instrument')), before = Number(query.get('before'))
    reads.push(instrument)
    const close = instrument === id ? 180500 : 182500
    return route.fulfill({ json: { instrument, currency: 'KRW', interval: '1m', bars: [[before - 60, close, close, close, close]], approximate: [], nextBefore: null } })
  })
  let movedDocument = false
  await page.route(`**${domesticDailyPath}`, route => route.fulfill({ contentType: 'text/html', body: movedDocument
    ? domesticDailyView(Object.fromEntries(['SAMSUNG', 'SKHYNIX', 'HYUNDAI'].map(key => [`binance:${key}USDT`, domesticDailyBars.slice(1)])), 'binance-krw-daily-ohlc-v1')
    : domesticDailyView() }))
  await page.goto('/markets/demo-smsn-usdc')
  await expect.poll(stream.views).toEqual([`domestic-krw:${id}`])
  await stream.send('snapshot', await packet(false, [182000, 182100, 182200]), id)
  const price = page.getByTestId('quote-price'), pair = page.locator('.detail-pair')
  const chart = page.getByRole('region', { name: '캔들 차트' }), close = chart.locator('.candle-legend b').last()
  await expect.poll(() => quotePriceText(price)).toBe('182,200원')
  await expect(pair).toHaveText('SMSN/USDC')
  await expect(page.getByTestId('quote-change')).toHaveText('(+2.00%)')
  await chart.getByRole('group', { name: /가격과 거래량 차트/ }).press('Home')
  await expect(chart).toHaveAttribute('data-bars', '4')
  expect(reads).toEqual([earlier])

  // A partial frame of the new source changes nothing by itself: the view is read again as a whole.
  await stream.send('quotes', await packet(true, [181000]), id)
  await page.clock.runFor(200)
  await expect.poll(() => quotePriceText(price)).toBe('182,200원')
  await expect(chart).toHaveAttribute('data-bars', '4')
  await expect.poll(async () => { await page.clock.runFor(500); return stream.connections() }).toBe(2)
  await expect.poll(stream.views).toEqual([`domestic-krw:${id}`])
  await stream.send('snapshot', await packet(true, [180900, 181000]), id)
  await expect.poll(() => quotePriceText(price)).toBe('181,000원')
  await expect(pair).toHaveText('SAMSUNG/USDT')
  await expect(page.getByTestId('quote-change')).toHaveText('(+1.00%)')
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(close).toHaveText('181,000')
  await stream.send('quotes', await packet(true, [181100]), id)
  await expect(close).toHaveText('181,100')
  await chart.getByRole('group', { name: /가격과 거래량 차트/ }).press('Home')
  await expect(chart).toHaveAttribute('data-bars', '3')
  expect(reads).toEqual([earlier, id])
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  await expect(guide).toContainText('바이낸스 주식 무기한선물 가격 × 바이낸스 USDT/USD × Open Exchange Rates USD/KRW (시간당)')
  await expect(guide).not.toContainText(/Hyperliquid|업비트/)
  await page.keyboard.press('Escape')

  // The daily document still holds the earlier contract: its bars are not shown under the new price.
  await chart.getByRole('button', { name: '일', exact: true }).click()
  await expect(page.getByText('과거 원화 캔들을 불러오지 못했습니다.')).toBeVisible()
  await expect(chart).toHaveAttribute('data-bars', '0')
  movedDocument = true
  await page.clock.fastForward(61_000)
  await expect(chart).toHaveAttribute('data-bars', '2')
  await expect(close).toHaveText('181,100')
})

const domesticDailyMethod = 'hyperliquid-krw-daily-ohlc-v2'
const domesticDailyPath = '/market-view/domestic-stock-history-ohlc'
const domesticDailyBars = [
  [Date.UTC(2026, 10, 23) / 1000, 1_130_000, 1_180_000, 1_050_000, 1_160_000],
  [Date.UTC(2026, 10, 24) / 1000, 1_195_405, 1_203_499, 1_065_146, 1_092_988],
  [Date.UTC(2026, 10, 25) / 1000, 1_092_988, 1_101_111, 1_030_444, 1_040_123],
]
const domesticDailySeries = Object.fromEntries(['SMSN', 'SKHX', 'HYUNDAI'].map(coin => [
  `hyperliquid:xyz:${coin}`, domesticDailyBars,
]))
function domesticDailyView(series: Record<string, number[][]> = domesticDailySeries, method = domesticDailyMethod) {
  return `<section data-method="${method}" data-live-from="2026-11-25" data-provisional-day="2026-11-25"><samp data-bars="${Buffer.from(JSON.stringify(series)).toString('base64')}"></samp></section>`
}

test('domestic live minute and long bars follow the quote and retain the low on rebound', async ({ page }) => {
  await sources(page)
  const time = Date.parse('2026-11-25T06:00:00Z')
  const day = Date.UTC(2026, 10, 25) / 1000
  const instrument = 'hyperliquid:xyz:SKHX'
  await page.clock.install({ time })
  const stream = await controlDomesticStockStream(page)
  let historyReads = 0
  await page.route(`**${domesticDailyPath}`, route => {
    historyReads++
    return route.fulfill({ contentType: 'text/html', body: domesticDailyView() })
  })
  await page.goto('/markets/demo-sk-hynix')
  await expect.poll(stream.connections).toBe(1)
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const legend = chart.locator('.candle-legend b')
  const send = (event: 'snapshot' | 'quotes', high: number, low: number, close: number) =>
    stream.send(event, { SKHYNIX: { value: String(close) } }, {
      [instrument]: [[time / 1000, 1_040_000, high, low, close]],
    }, {}, {
      [instrument]: [[day, 1_092_988, 1_101_111, low, close]],
    })
  await send('snapshot', 1_040_000, 1_040_000, 1_040_000)
  await expect(chart).toHaveAttribute('data-bars', '1')
  const canvas = await chart.locator('canvas').first().elementHandle()
  await send('quotes', 1_040_000, 1_010_000, 1_010_000)
  await expect(legend).toHaveText(['1,040,000', '1,040,000', '1,010,000', '1,010,000'])
  await send('quotes', 1_045_000, 1_010_000, 1_045_000)
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('1,045,000원')
  await expect(legend).toHaveText(['1,040,000', '1,045,000', '1,010,000', '1,045,000'])
  expect(await requiredFixture(canvas).evaluate(element => element.isConnected)).toBe(true)
  for (const period of ['일', '주', '월', '년']) {
    await chart.getByRole('button', { name: period, exact: true }).click()
    await expect(legend.last()).toHaveText('1,045,000')
    await expect(legend.nth(2)).toHaveText('1,010,000')
  }
  await send('quotes', 1_046_000, 1_010_000, 1_046_000)
  await expect(legend.last()).toHaveText('1,046,000')
  await expect(legend.nth(2)).toHaveText('1,010,000')
  expect(historyReads).toBeGreaterThan(0)
})

test('the domestic OHLC view rejects bad or cross-origin payloads before delivery', async () => {
  const url = new URL(domesticDailyPath, 'https://orne.test')
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty' })
  const read = () => Promise.resolve(domesticDailyView())
  expect((await marketViewResponse(url, 'GET', headers, read)).status).toBe(200)
  headers.set('Origin', 'https://example.test')
  expect((await marketViewResponse(url, 'GET', headers, read)).status).toBe(403)
  headers.delete('Origin')
  // Each method names its own three contracts; a document mixing the two sources is refused.
  const moved = Object.fromEntries(['SAMSUNG', 'SKHYNIX', 'HYUNDAI'].map(key => [`binance:${key}USDT`, domesticDailyBars]))
  const { 'binance:HYUNDAIUSDT': _, ...two } = moved
  const answer = async (body: string) => (await marketViewResponse(url, 'GET', headers, () => Promise.resolve(body))).status
  expect(await answer(domesticDailyView(moved, 'binance-krw-daily-ohlc-v1'))).toBe(200)
  for (const body of [domesticDailyView(moved), domesticDailyView(domesticDailySeries, 'binance-krw-daily-ohlc-v1'), domesticDailyView(moved, 'unknown-v1'),
    domesticDailyView({ ...two, 'hyperliquid:xyz:HYUNDAI': domesticDailyBars }, 'binance-krw-daily-ohlc-v1')]) expect(await answer(body)).toBe(204)
  const invalidDate = () => Promise.resolve(domesticDailyView().replace('data-live-from="2026-11-25"', 'data-live-from="2026-11-31"'))
  expect((await marketViewResponse(url, 'GET', headers, invalidDate)).status).toBe(204)
  for (const bars of [
    [[domesticDailyBars[0][0], 12, 11, 8, 10]],
    [[domesticDailyBars[0][0] + 1, 10, 12, 8, 11]],
    [[domesticDailyBars[0][0], 10, 12, 8, 0]],
    [[Date.UTC(2026, 10, 26) / 1000, 10, 12, 8, 11]],
    [...domesticDailyBars].reverse(),
  ]) {
    const invalid = () => Promise.resolve(domesticDailyView({ ...domesticDailySeries, 'hyperliquid:xyz:SKHX': bars }))
    expect((await marketViewResponse(url, 'GET', headers, invalid)).status).toBe(204)
  }
})

test('migrated domestic charts use Hyperliquid OHLC for all displayed periods', async ({ page }) => {
  const paths = await sources(page)
  await page.clock.install({ time: new Date('2026-11-25T06:00:00Z') })
  const assets = [
    ['demo-smsn-usdc', 'SAMSUNG', 'SMSN'],
    ['demo-sk-hynix', 'SKHYNIX', 'SKHX'],
    ['demo-hyundai', 'HYUNDAI', 'HYUNDAI'],
  ]
  let ready = false
  await mockDomesticStockStream(page,
    () => ready ? {} : { SAMSUNG: { value: null }, SKHYNIX: { value: null }, HYUNDAI: { value: null } },
    now => ready ? Object.fromEntries(assets.map(([, , coin]) => [
      `hyperliquid:xyz:${coin}`, [[Math.floor(now / 60000) * 60, 120, 125, 119, 124]],
    ])) : {},
  )
  let dailyReads = 0
  let latestClose = 1_040_123
  await page.route(`**${domesticDailyPath}`, route => {
    dailyReads++
    const updatedBars = domesticDailyBars.map((bar, i) => i === 2 ? [...bar.slice(0, 4), latestClose] : bar)
    return route.fulfill({
      contentType: 'text/html', body: domesticDailyView({ ...domesticDailySeries, 'hyperliquid:xyz:SKHX': updatedBars }),
    })
  })
  const legacyHistory: string[] = []
  page.on('request', request => {
    if (['/market-view/domestic-stock-history'].includes(new URL(request.url()).pathname)) legacyHistory.push(request.url())
  })
  const chart = page.getByRole('region', { name: '캔들 차트' })
  for (const [id, , coin] of assets) {
    ready = false
    await page.goto(`/markets/${id}`)
    await expect(chart).toHaveAttribute('data-bars', '0')
    await expect(page.getByTestId('quote-price')).toHaveCount(0)
    ready = true
    await page.reload()
    await expect(page.locator('.detail-pair')).toHaveText(`${coin}/USDC`)
    await expect(chart).toHaveAttribute('data-bars', '1')
    await expect(chart.locator('.candle-legend b').last()).toHaveText('124')
    if (coin !== 'SKHX') continue
    const legend = chart.locator('.candle-legend b')
    await chart.getByRole('button', { name: '일', exact: true }).click()
    await expect(chart).toHaveAttribute('data-bars', '3')
    await expect(legend).toHaveText(['1,092,988', '1,101,111', '1,030,444', '1,040,123'])
    const inProgress = chart.getByText('진행 중', { exact: true })
    await expect(inProgress).toBeVisible()
    await chart.getByRole('group', { name: /가격과 거래량 차트/ }).press('ArrowLeft')
    await expect(legend).toHaveText(['1,195,405', '1,203,499', '1,065,146', '1,092,988'])
    await expect(inProgress).toHaveCount(0)
    const initialDailyReads = dailyReads
    expect(initialDailyReads).toBeGreaterThan(0)
    for (const label of ['주', '월', '년']) {
      await chart.getByRole('button', { name: label, exact: true }).click()
      await expect(chart).toHaveAttribute('data-bars', '1')
      await expect(legend).toHaveText(['1,130,000', '1,203,499', '1,030,444', '1,040,123'])
      await expect(inProgress).toHaveCount(0)
    }
    expect(dailyReads).toBe(initialDailyReads)
    await chart.getByRole('button', { name: '일', exact: true }).click()
    latestClose = 1_050_123
    await page.clock.fastForward(15 * 60_000 + 100)
    await expect(legend.last()).toHaveText('1,050,123')
    await expect(inProgress).toBeVisible()
    expect(dailyReads).toBe(initialDailyReads + 1)

    await page.clock.fastForward(18 * 60 * 60_000)
    await expect(inProgress).toHaveCount(0)
    await chart.getByLabel('봉 주기', { exact: true }).selectOption('1m')
    await expect(chart.locator('.candle-legend b').last()).toHaveText('124')
  }
  expect(legacyHistory).toEqual([])
  expect(paths.filter(path => path.includes('/reference-bars?'))).toEqual([])
})

test('a malformed volume leaves the candle and the current quote usable', async ({ page }) => {
  await sources(page)
  let quantity: unknown = 1
  await page.route(/\/reference-bars\?/, route => {
    const bar = { openTime: '2026-11-05T10:01:00Z', open: '122', high: '124', low: '121', close: '123', sourceVolume: { quantity } }
    return route.fulfill({ json: {
      status: 'available', reasons: [], barType: 'sampled_converted_reference', nextBefore: null,
      items: [null, { ...bar, openTime: 'bad timestamp' }, { ...bar, high: 'not a price' }, bar],
    } })
  })
  for (const [input, hasVolume] of [[1, true], [0, true], [{ invalid: true }, false]] as const) {
    quantity = input
    await page.goto('/markets/demo-soxl-usd')
    await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '1')
    await expect(page.locator('.candle-chart')).toHaveAttribute('data-volume', String(hasVolume))
    await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toContain('123.45')
  }
})

test('a chart mount failure keeps the detail page interactive and recovers on retry', async ({ page }) => {
  await sources(page)
  await page.addInitScript(() => {
    const append = Element.prototype.appendChild
    let fail = true
    Element.prototype.appendChild = function <T extends Node>(child: T) {
      if (fail && this.classList.contains('candle-canvas')) {
        fail = false
        throw new Error('Test chart mount failure')
      }
      return append.call(this, child) as T
    }
  })
  await page.goto('/markets/demo-soxl-usd')
  await expect(page.getByRole('button', { name: '다시 시도', exact: true })).toBeVisible()
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toContain('123.45')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '2')
})
