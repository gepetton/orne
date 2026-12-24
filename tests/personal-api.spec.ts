import { requiredFixture } from './required-fixture'
import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
import { arenaFixture, contestId } from './arena-fixture'
import { answerQuotesFromRest, controlDomesticKrwStream, mockDomesticStocks, mockDomesticStockStream } from './domestic-stock-fixture'
import { quotePriceText } from './quote-price'
const api = 'https://api.orne.test/api/v1'
const member = { id: 'a0000000-0000-0000-0000-000000000001', createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T00:00:00Z' }
const product = { id: 'b0000000-0000-0000-0000-000000000001', code: 'SAMSUNG-UNIT', marketId: 'binance-samsung', assetId: 'SAMSUNG', currency: 'USDT', unit: 'contract', quantityStep: '0.01', maxQuantity: '100', feeRate: '0.00015' }
const unavailableSummary = { evaluatedAt: '2026-11-19T00:00:00Z', currency: 'KRW', positionCount: 1, status: 'unavailable', netProceedsKrw: null, remainingBasisKrw: null, unrealizedNetKrw: null, netReturnPercent: null }
async function fixture(page: Page, options: { missing?: boolean; empty?: boolean; lost?: boolean; openLost?: boolean; filters?: boolean; quantities?: boolean } = {}) {
  const exp = Math.floor(Date.now()/1000)+3600
  const token = `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: member.id, exp, aud: 'authenticated' })).toString('base64url')}.test`
  const session = { access_token: token, refresh_token: 'test-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user: { id: member.id, aud: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {}, created_at: member.createdAt } }
  await page.addInitScript(value => localStorage.setItem('orne:auth:v1', JSON.stringify(value)), session)
  // A lost order fails the first try and both quiet resends, so the member's own retry is what lands.
  let exists = !options.missing, lost = options.lost ? 3 : 0, opens = 0, cancels = 0
  const submitted: Record<string,string>[] = [], orders: Record<string,unknown>[] = []
  await page.route(`${api}/**`, async route => {
    const req=route.request(), url=new URL(req.url()), path=url.pathname.replace('/api/v1','')
    if(path.startsWith('/auth/'))return route.fulfill({json:{member,provider:'google'}})
    if(path==='/me/profile')return route.fulfill({json:{nickname:'테스트'}})
    if(path.endsWith('/reference-bars'))return route.fulfill({json:{items:[],nextBefore:null,status:'unavailable',reasons:['NO_BARS_IN_RANGE'],barType:'sampled_converted_reference'}})
    if(!path.startsWith('/me/personal-account'))return route.fulfill({json:path.endsWith('reference-price')?{value:'100',currency:'KRW',status:'single_market',asOf:new Date().toISOString(),reasons:[],change24h:null}:{items:[],nextBefore:null,status:'unavailable',reasons:[]}})
    expect(req.headers().authorization).toBe(`Bearer ${token}`)
    if(path==='/me/personal-account') { if(req.method()==='POST'){expect(req.postDataJSON()).toEqual({});opens++;exists=true;if(options.openLost && opens===1)return route.abort('failed')} return route.fulfill(exists?{json:{id:member.id,mode:'cashless_personal'}}:{status:404,json:{code:'RESOURCE_NOT_FOUND'}}) }
    if(path.endsWith('/products'))return route.fulfill({json:{items:options.empty?[]:[{...product,...(options.filters?{priceTick:'0.05',minNotional:'50'}:{}),...(options.quantities?{minQuantity:'0.5',marketMinQuantity:'1',marketMaxQuantity:'2'}:{})}],nextCursor:null}})
    if(path.endsWith('/valuation-summary'))return route.fulfill({json:unavailableSummary})
    if(path.endsWith('/valuation'))return route.fulfill({json:{items:[{position:{marketId:'binance-samsung',instrumentId:'binance:SAMSUNGUSDT',currency:'USDT',unit:'contract',quantity:'2',availableQuantity:'1.5',reservedQuantity:'0.5',averageEntryPrice:'100'},value:null,reporting:{status:'unavailable',unrealizedNetKrw:null,assetPnlKrw:null,fxPnlKrw:null}}],nextCursor:null}})
    if(path.endsWith('/trades'))return route.fulfill({json:{items:[],nextCursor:null}})
    if(path.endsWith('/cancel')){cancels++;expect(req.postDataJSON()).toEqual({});orders[0]={...orders[0],status:'cancelled',cancelledQuantity:orders[0].remainingQuantity,remainingQuantity:'0'};return route.fulfill({json:{order:orders[0],tradeIds:[]}})}
    if(path.endsWith('/orders')) {
      if(req.method()==='GET')return route.fulfill({json:{items:[...orders].reverse(),nextCursor:null}})
      const body=req.postDataJSON();submitted.push(body)
      let order=orders.find(o=>o.clientKey===body.clientKey)
      if(!order){order={...body,quantity:body.quantity??'2',inputAmount:body.amount??null,id:'c0000000-0000-0000-0000-000000000001',side:body.side.toUpperCase(),status:body.type==='market'?'partially_filled':'open',filledQuantity:body.type==='market'?'0.5':'0',remainingQuantity:body.type==='market'?'0':body.quantity??'2',cancelledQuantity:body.type==='market'?'0.5':'0',createdAt:new Date().toISOString(),reason:null};orders.push(order)}
      if(lost>0){lost--;return route.abort('failed')}
      return route.fulfill({json:{order,tradeIds:[]}})
    }
    if(req.method()==='GET' && path.startsWith('/me/personal-account/orders/')) {
      const order = orders.find(item => item.id === path.split('/').at(-1))
      return route.fulfill(order ? { json: { order, tradeIds: [] } } : { status: 404, json: { code: 'RESOURCE_NOT_FOUND' } })
    }
    // A server from before share splits has no such read.
    if(path.endsWith('/split-adjustments'))return route.fulfill({status:404,json:{code:'RESOURCE_NOT_FOUND'}})
    throw new Error('Unhandled '+path)
  })
  // After the catch-all so their site-status answer, which turns the display socket on, wins.
  answerQuotesFromRest(page)
  await mockDomesticStocks(page)
  const stream = await mockDomesticStockStream(page, undefined, now => {
    const time = Math.floor(now / 60000) * 60
    const bars = [-120, -60, 0].map(offset => [time + offset, 120, 125, 119, 123.45])
    return { 'hyperliquid:xyz:SMSN': bars, 'hyperliquid:xyz:SKHX': bars }
  })
  return { submitted, orders, opens:()=>opens, cancels:()=>cancels, stream }
}
test('mobile service tabs leave room while entering a practice order', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page)
  await page.goto('/practice?market=binance-samsung')
  const tabs = page.getByRole('navigation', { name: '서비스 메뉴' })
  const quantity = page.locator('#personal-quantity')
  await expect(tabs.getByRole('link', { name: '모의매매' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('group', { name: '주문하기' }).getByRole('button', { name: '매수' }).click()
  await expect(page.locator('.app-header')).toHaveCSS('height', '0px')
  await expect(page.getByRole('link', { name: 'ORNE' })).toBeHidden()
  await quantity.focus()
  await expect(tabs).toBeHidden()
  await quantity.blur()
  await expect(tabs).toBeVisible()
})

test('phone practice home shows the account, then holdings and orders, then the tradable list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page)
  await page.goto('/practice')
  const account = page.getByRole('region', { name: '내 계좌' })
  const activity = page.getByRole('region', { name: '보유 및 거래 내역' })
  const list = page.getByRole('complementary', { name: '거래 종목' })
  await expect(account).toContainText('평가손익')
  // The summary is unavailable in this fixture, so the amount stays a dash instead of a zero.
  await expect(account.locator('.mobile-account-value')).toContainText('—')
  await expect(activity.getByRole('button', { name: /차트 보기/ }).first()).toBeVisible()
  const [a, b, c] = await Promise.all([account, activity, list].map(async item => requiredFixture(await item.boundingBox())))
  expect(a.y + a.height).toBeLessThanOrEqual(b.y)
  expect(b.y + b.height).toBeLessThanOrEqual(c.y)
  await expect(page.getByRole('form', { name: '개인 모의매매 주문' })).toBeHidden()
  await activity.getByRole('button', { name: /차트 보기/ }).first().click()
  await expect(page).toHaveURL(/[?&]market=binance-samsung/)
  await expect(page.getByRole('group', { name: '주문하기' })).toBeVisible()
})

test('OpenAI remains labelled pre-IPO and can be bought in practice share units', async ({ page }) => {
  const f = await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [
    { ...product, id: 'ant-product', assetId: 'ANT', marketId: 'binance-ant', code: 'ANTUSDT' },
    { ...product, id: 'openai-product', assetId: 'OPENAI', marketId: 'binance-openai', code: 'OPENAIUSDT' },
  ], nextCursor: null } }))
  await page.goto('/practice')
  const list = page.locator('.terminal-instruments')
  await expect(list.getByRole('button', { name: /앤트로픽/ })).not.toContainText('IPO 예정')
  const openAi = list.getByRole('button', { name: /OpenAI/ })
  await expect(openAi).toContainText('IPO 예정')
  await openAi.click()
  await expect(page.locator('#personal-input-hint')).toContainText('수량 단위0.01주')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.submitted[0]).toMatchObject({ productId: 'openai-product', side: 'buy', quantity: '1' })
})

test('market, practice and Arena show the same stock candle, quote and change', { tag: '@smoke' }, async ({ page }) => {
  await fixture(page)
  await arenaFixture(page, { joined: true })
  const stream = await controlDomesticKrwStream(page)
  await page.addInitScript(() => {
    const stroke = CanvasRenderingContext2D.prototype.stroke
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (this.getLineDash().length && (this.strokeStyle === '#f04452' || this.strokeStyle === '#3182f6')) {
        this.canvas.dataset.quoteLineColor = this.strokeStyle
      }
      Reflect.apply(stroke, this, args)
    }
  })
  const instrument = 'binance:SAMSUNGUSDT', source = 'hyperliquid:xyz:SMSN'
  const modes = ['market', 'practice', 'arena']
  for (const mode of modes) {
    await page.goto(mode === 'market' ? '/markets/demo-smsn-usdc' : mode === 'practice' ? '/practice' : `/competitions/trade?contest=${contestId}`)
    await expect.poll(stream.requests).toContain('?' + new URLSearchParams({ instrument }))
    const now = Date.now(), time = Math.floor((now - 500) / 60000) * 60
    const row = { instrumentId: instrument, sourceInstrument: source, state: 'available', value: '170000',
      asOf: new Date(now - 500).toISOString(), expiresAt: new Date(now + 28000).toISOString(), fxObservedAt: new Date(now - 2000).toISOString(),
      closesAt: new Date(now - 86400000).toISOString(), baselineKrw: '160000', absolute: '10000', percent: '6.25', basisFxSource: 'provider' }
    await stream.send('snapshot', { items: [row], bars: { [source]: [[time, 169000, 173000, 168500, 170000]] } }, instrument)
    const header = page.locator(mode === 'market' ? '.detail-price-values' : '.terminal-current-quote')
    await expect(header).toContainText('+6.25%')
    if (mode === 'market') await expect.poll(() => quotePriceText(header.getByTestId('quote-price'))).toBe('170,000원')
    else await expect(header.locator('[data-price-value]')).toHaveAttribute('data-price-value', '170000')
    const chart = page.getByRole('region', { name: '캔들 차트' })
    await expect(chart.locator('.candle-legend b')).toHaveText(['169,000', '173,000', '168,500', '170,000'])
    await expect(chart.locator('canvas[data-quote-line-color="#f04452"]').first()).toBeVisible()
    await stream.send('quotes', { items: [{ ...row, value: '159000', percent: '-0.625', absolute: '-1000' }] }, instrument)
    await expect(header).toContainText('-0.63%')
    await expect(chart.locator('canvas[data-quote-line-color="#3182f6"]').first()).toBeVisible()
  }
})

test('newly listed equities use the enabled product, share quantity and chart currency', async ({ page }) => {
  const f = await fixture(page)
  const listings = [
    ['lgelectronics', 'LG전자', 'KRW'], ['hanmi', '한미반도체', 'KRW'],
    ['samsungem', '삼성전기', 'KRW'], ['soxs', 'SOXS', 'USD'],
    ['tqqq', 'TQQQ', 'USD'], ['sqqq', 'SQQQ', 'USD'],
  ]
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: {
    items: listings.map(([symbol, , currency]) => ({
      ...product, id: symbol, code: symbol.toUpperCase(), assetId: symbol, marketId: 'binance-' + symbol, currency,
    })), nextCursor: null,
  } }))
  const chartRequests: string[] = []
  page.on('request', request => chartRequests.push(request.url()))
  await page.goto('/practice')
  for (const [symbol, name, currency] of listings) {
    await page.locator('.terminal-instruments button').filter({ hasText: name }).click()
    const instrument = 'binance:' + symbol.toUpperCase() + 'USDT'
    const referenceBars = (wanted?: string) => chartRequests.some(request => {
      const url = new URL(request)
      return decodeURIComponent(url.pathname).endsWith('/' + instrument + '/reference-bars') && (!wanted || url.searchParams.get('currency') === wanted)
    })
    // On the display socket a domestic chart draws the KRW minutes of its own view; overseas listings read converted bars.
    if (currency === 'KRW') {
      await expect.poll(f.stream.views).toContain('domestic-krw:' + instrument)
      expect(referenceBars()).toBe(false)
    } else await expect.poll(() => referenceBars(currency)).toBe(true)
    await expect(page.locator('.terminal-asset-heading')).toHaveAccessibleName(name)
    await expect(page.locator('#personal-input-hint')).toContainText('주')
  }
})

test('instrument scrollbar stays transparent until scrolling and hides after idle without layout shift', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: Array.from({ length: 26 }, (_, index) => ({ ...product, id: `scroll-${index}` })), nextCursor: null } }))
  await page.goto('/practice')
  const list = page.locator('.personal-trading-page .terminal-instruments')
  await expect(list.locator('li')).toHaveCount(26)
  await page.locator('.terminal-workspace .candle-chart').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const layout = await list.evaluate(element => {
    const edge = element.getBoundingClientRect().bottom
    const workspace = element.closest('.terminal-workspace')
    if (!workspace) throw new Error('Missing trading workspace')
    const divider = workspace.getBoundingClientRect().bottom - Number.parseFloat(getComputedStyle(workspace).borderBottomWidth)
    const chart = workspace.querySelector('.candle-chart')
    if (!chart) throw new Error('Missing candle chart')
    const chartBottom = chart.getBoundingClientRect().bottom
    const partial = Array.from(element.children, row => row.getBoundingClientRect())
      .find(row => row.top < edge && row.bottom > edge)
    return { dividerGap: divider - edge, chartGap: divider - chartBottom, visibleFraction: partial ? (edge - partial.top) / partial.height : 0 }
  })
  expect(layout.dividerGap).toBeCloseTo(8)
  expect(layout.chartGap).toBeCloseTo(8)
  expect(layout.visibleFraction).toBeGreaterThan(0.3)
  expect(layout.visibleFraction).toBeLessThan(0.65)
  const width = await list.evaluate(element => element.clientWidth)
  await expect(list).toHaveCSS('scrollbar-color', 'rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)')
  await list.evaluate(element => { element.scrollTop = 200 })
  await expect(list).toHaveAttribute('data-scrolling', 'true')
  await expect(list).toHaveCSS('scrollbar-color', 'rgb(152, 164, 175) rgba(0, 0, 0, 0)')
  await expect(list).toHaveAttribute('data-scrolling', 'false')
  await expect(list).toHaveCSS('scrollbar-color', 'rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)')
  expect(await list.evaluate(element => element.clientWidth)).toBe(width)
  await page.keyboard.press('Tab')
  await list.getByRole('button').last().focus()
  await expect(list).toHaveAttribute('data-scrolling', 'false')
  await expect(list).toHaveCSS('scrollbar-color', 'rgb(152, 164, 175) rgba(0, 0, 0, 0)')
})

test('order input guidance explains the quantity step and shows the minimum in the buy summary', async ({ page }) => {
  const f = await fixture(page, { filters: true, quantities: true })
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  const hint = ticket.locator('#personal-input-hint')
  const minimum = ticket.locator('.terminal-estimate #personal-minimum-order')
  const holdingCap = hint.getByText('1억 원', { exact: true })
  const quantityStep = hint.getByText('0.01주', { exact: true })
  await expect(ticket.getByLabel('수량', { exact: true })).toHaveValue('1')
  await expect(quantityStep).toBeVisible()
  await expect(hint).toHaveText('수량 단위0.01주총 보유 한도1억 원주문 가능 금액—')
  await expect(minimum.getByText('최소 주문금액', { exact: true })).toBeVisible()
  await expect(minimum.getByText('50 USDT · 수수료 별도', { exact: true })).toBeVisible()
  await expect(holdingCap).toBeVisible()
  const stepBox = requiredFixture((await quantityStep.boundingBox()))
  const capBox = requiredFixture((await holdingCap.boundingBox()))
  expect(capBox.y).toBeGreaterThanOrEqual(stepBox.y + stepBox.height)
  expect(capBox.x + capBox.width).toBeCloseTo(stepBox.x + stepBox.width)
  await expect(ticket.getByText(/매도 가능/)).toHaveCount(0)
  await expect(ticket.getByText('주문 조건', { exact: true })).toHaveCount(0)
  await ticket.getByRole('button', { name: '지정가', exact: true }).click()
  await expect(minimum).toBeVisible()
  await ticket.getByRole('button', { name: '금액으로', exact: true }).click()
  const remainderNote = hint.getByText('수량 단위에 따라 잔액이 남을 수 있어요.', { exact: false })
  await expect(remainderNote).toHaveCount(0)
  await expect(minimum).toBeVisible()
  await expect(holdingCap).toBeVisible()
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await expect(remainderNote).toHaveCount(0)
  await expect(ticket.getByLabel('매수 금액 (수수료 포함 · USDT)', { exact: true })).toBeVisible()
  await ticket.getByRole('button', { name: '매도', exact: true }).click()
  const availableToSell = hint.getByText('1.5주', { exact: true })
  for (const method of ['지정가', '시장가']) {
    await ticket.getByRole('button', { name: method, exact: true }).click()
    await expect(availableToSell).toBeVisible()
    const [step, available] = await Promise.all([quantityStep.boundingBox(), availableToSell.boundingBox()])
    expect(requiredFixture(available).y - (requiredFixture(step).y + requiredFixture(step).height)).toBeGreaterThanOrEqual(0)
  }
  await expect(minimum).toHaveCount(0)
  await expect(holdingCap).toHaveCount(0)
  await expect(hint.getByText('주문 가능 금액')).toHaveCount(0)
  expect(f.submitted).toHaveLength(0)
})

test('desktop order action stays at the bottom through method, side and scroll changes', async ({ page }) => {
  await fixture(page, { filters: true })
  await page.goto('/practice')
  const workspace = page.locator('.personal-trading-page .terminal-workspace')
  const orderForm = page.getByRole('form', { name: '개인 모의매매 주문' })
  const limit = orderForm.getByRole('button', { name: '지정가', exact: true })
  const market = orderForm.getByRole('button', { name: '시장가', exact: true })
  const submit = orderForm.locator('button[type="submit"]')
  const orderFields = orderForm.locator('.personal-order-scroll')
  await workspace.locator('.candle-chart').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const divider = () => workspace.evaluate(el => el.getBoundingClientRect().bottom + window.scrollY)
  const quantityLimit = await divider()
  const orderBottom = await orderForm.evaluate(el => el.getBoundingClientRect().bottom + window.scrollY)
  const bottomGap = () => submit.evaluate(button => {
    const form = button.closest('form')
    if (!form) throw new Error('Missing order form')
    return form.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom
  })
  const orderAmount = orderForm.locator('.terminal-estimate > div').last()
  const amountGap = async () => {
    const [row, button] = await Promise.all([orderAmount.boundingBox(), submit.boundingBox()])
    return requiredFixture(button).y - requiredFixture(row).y - requiredFixture(row).height
  }
  expect(quantityLimit - orderBottom).toBeCloseTo(1)
  expect(await bottomGap()).toBeCloseTo(12)
  await expect(orderAmount.getByText('주문금액', { exact: true })).toBeVisible()
  expect(await amountGap()).toBeCloseTo(8)
  await expect(submit).toHaveText('매수 주문')
  await expect(submit).toBeInViewport({ ratio: 1 })
  await market.click()
  const quantityMarket = await divider()
  await orderForm.getByRole('button', { name: '금액으로', exact: true }).click()
  const amountMarket = await divider()
  await limit.click()
  const amountLimit = await divider()
  expect({ quantityMarket, amountMarket, amountLimit }).toEqual({
    quantityMarket: quantityLimit, amountMarket: quantityLimit, amountLimit: quantityLimit,
  })
  await orderForm.getByLabel('주문가격 (USDT)', { exact: true }).fill('25.01')
  await orderForm.getByLabel('매수 금액 (수수료 포함 · USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('alert')).toContainText('가격은 0.05 단위')
  expect(await divider()).toBe(quantityLimit)
  // Simulate a long form so the scroll behavior also runs with short fixture values.
  await page.addStyleTag({ content: '.personal-order-scroll fieldset { padding-block-end: 220px; }' })
  await orderFields.evaluate(el => { el.scrollTop = el.scrollHeight })
  expect(await orderFields.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await bottomGap()).toBeCloseTo(12)
  expect(await amountGap()).toBeCloseTo(8)
  await expect(submit).toBeInViewport({ ratio: 1 })
  await market.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await orderForm.getByRole('button', { name: '매도', exact: true }).click()
  await expect(submit).toHaveText('매도 주문')
  await expect(submit).toBeInViewport({ ratio: 1 })
  expect(await bottomGap()).toBeCloseTo(12)
  expect(await amountGap()).toBeCloseTo(8)
  expect(await divider()).toBe(quantityLimit)
})

test('pending product lookup shows the trading skeleton instead of a preparation message', async ({ page }) => {
  const f = await fixture(page)
  let requested = false
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route(`${api}/me/personal-account/products?**`, async route => {
    requested = true
    await pending
    await route.fallback()
  })
  try {
    await page.goto('/practice')
    await expect.poll(() => requested).toBe(true)
    await expect(page.getByLabel('모의매매 준비', { exact: true })).toBeVisible()
    await expect(page.getByText('거래 준비 중', { exact: true })).toHaveCount(0)
    await expect(page.getByText('불러오는 중', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('form', { name: '개인 모의매매 주문' })).toHaveCount(0)
  } finally { release() }
  await expect(page.getByRole('form', { name: '개인 모의매매 주문' })).toBeVisible()
  await expect(page.getByLabel('모의매매 준비', { exact: true })).toHaveCount(0)
  expect(f.submitted).toHaveLength(0)
})

test('holding opens its own trading chart page at 390px and back returns to the home', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/practice')
  const holding = page.getByRole('region', { name: '보유 및 거래 내역' }).getByRole('button', { name: '삼성전자 차트 보기' })
  await expect(holding).toContainText('—')
  await holding.click()
  await expect(page).toHaveURL(/[?&]market=binance-samsung/)
  await expect(page.getByRole('region', { name: '선택한 종목 차트' }).getByRole('heading', { name: '삼성전자' })).toBeVisible()
  await page.getByRole('button', { name: '뒤로가기' }).click()
  await expect(page).not.toHaveURL(/market=/)
  await expect(holding).toBeVisible()
  expect(f.submitted).toHaveLength(0)
})

for (const width of [1440]) {
  test(`holding opens the matching trading chart at ${width}px`, async ({ page }) => {
    const f = await fixture(page)
    const nvidia = { ...product, id: 'nvda-product', code: 'NVDA', assetId: 'NVDA', marketId: 'binance-nvda' }
    await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [product, nvidia], nextCursor: null } }))
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/practice')
    const list = page.getByRole('complementary', { name: '거래 종목' })
    await list.getByRole('button', { name: /엔비디아/ }).click()
    const chart = page.getByRole('region', { name: '선택한 종목 차트' })
    await expect(chart.getByRole('heading', { name: '엔비디아' })).toBeVisible()
    const holding = page.getByRole('button', { name: '삼성전자 차트 보기' })
    const table = page.getByRole('tabpanel', { name: '보유 종목' }).getByRole('table')
    await expect(table.getByRole('columnheader', { name: '평가금액', exact: true })).toBeVisible()
    const valuation = table.getByRole('row', { name: /삼성전자/ }).getByRole('cell').nth(3)
    await expect(valuation).toHaveText('—')
    await valuation.click()
    const heading = chart.getByRole('heading', { name: '삼성전자' })
    await expect(heading).toBeInViewport()
    await expect(chart).toBeFocused()
    await expect(list.getByRole('button', { name: /삼성전자/ })).toHaveAttribute('aria-pressed', 'true')
    await holding.focus()
    await holding.press('Enter')
    await expect(heading).toBeInViewport()
    expect(f.submitted).toHaveLength(0)
  })
}

test('holdings show the server KRW valuation above USD when available on desktop and mobile', async ({ page }) => {
  await fixture(page)
  const currencies = [
    { marketId: 'binance-nvda', instrumentId: 'binance:NVDAUSDT', currency: 'USD', netProceeds: '187.52', netProceedsKrw: '262528.4' },
    { marketId: 'binance-aapl', instrumentId: 'binance:AAPLUSDT', currency: 'USD', netProceeds: '90', netProceedsKrw: null },
    { marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', currency: 'KRW', netProceeds: '103000', netProceedsKrw: '103000' },
  ]
  await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: {
    items: currencies.map(({ marketId, instrumentId, currency, netProceeds, netProceedsKrw }) => ({
      position: { marketId, instrumentId, currency, unit: 'contract', quantity: '1', availableQuantity: '1', reservedQuantity: '0', averageEntryPrice: '100' },
      value: { netProceeds, unrealizedNet: null }, reporting: { netProceedsKrw },
    })), nextCursor: null,
  } }))
  await page.goto('/practice')
  // A phone lists holdings as rows: the KRW value first and the USD amount under it.
  await page.setViewportSize({ width: 390, height: 800 })
  const row = (name: string) => page.getByRole('button', { name: `${name} 차트 보기` }).locator('.mobile-holding-value')
  await expect(row('엔비디아').locator('strong')).toHaveText('262,528원')
  await expect(row('엔비디아').locator('small').first()).toHaveText('$187.52')
  await expect(row('애플').locator('strong')).toHaveText('$90.00')
  await expect(row('삼성전자').locator('strong')).toHaveText('103,000원')
  const table = page.getByRole('tabpanel', { name: '보유 종목' }).getByRole('table')
  const cell = (name: RegExp) => table.getByRole('row', { name }).getByRole('cell').nth(3)
  for (const width of [1440]) {
    await page.setViewportSize({ width, height: 800 })
    const dual = cell(/엔비디아/)
    await expect(dual.locator(':scope > span')).toHaveText('262,528원')
    await expect(dual.locator('small')).toHaveText('$187.52')
    await expect(dual.locator('small')).toHaveCSS('display', 'block')
    await expect(cell(/애플/)).toHaveText('$90.00')
    await expect(cell(/삼성전자/)).toHaveText('103,000원')
  }
})

test('first visit prepares account automatically and reload reuses it without submitting orders',async({page})=>{
  const f=await fixture(page,{missing:true});await page.goto('/practice')
  await expect(page.getByRole('form',{name:'개인 모의매매 주문'})).toBeVisible();expect(f.opens()).toBe(1)
  await expect(page.locator('.terminal-quote h2')).toHaveText('삼성전자')
  const holdings = page.getByRole('tabpanel', { name: '보유 종목' })
  await holdings.getByRole('button', { name: /삼성전자/ }).click()
  await expect(page.getByRole('region', { name: '선택한 종목 차트' })).toBeFocused()
  await expect(page.getByText('3,790,000')).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'개인 모의매매 시작하기'})).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('form',{name:'개인 모의매매 주문'})).toBeVisible()
  expect(f.opens()).toBe(1);expect(f.submitted).toHaveLength(0)
})
test('lost account creation response is recovered by reading without a second creation',async({page})=>{
  const f=await fixture(page,{missing:true,openLost:true});await page.goto('/practice')
  await expect(page.getByRole('alert')).toBeVisible();expect(f.opens()).toBe(1)
  await expect(page.getByRole('form',{name:'개인 모의매매 주문'})).toHaveCount(0)
  await page.getByRole('button',{name:'다시 불러오기',exact:true}).click()
  await expect(page.getByRole('form',{name:'개인 모의매매 주문'})).toBeVisible()
  expect(f.opens()).toBe(1);expect(f.submitted).toHaveLength(0)
})
for(const status of [403,503,404])test(`account read error ${status} never creates an account`,async({page})=>{
  const f=await fixture(page,{missing:true})
  await page.route(`${api}/me/personal-account`,route=>route.request().method()==='GET'?route.fulfill({status,json:{code:'UNEXPECTED_FAILURE'}}):route.fallback())
  await page.goto('/practice');await expect(page.getByRole('alert')).toBeVisible()
  expect(f.opens()).toBe(0);expect(f.submitted).toHaveLength(0)
})
test('lost market response survives reload and retries the exact idempotent request', { tag: '@smoke' },async({page})=>{
  const f=await fixture(page,{lost:true});await page.goto('/practice')
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button',{name:'매수 주문',exact:true}).click()
  const review = page.getByRole('dialog', { name: '삼성전자 1주를 시장가로 매수할까요?' })
  await expect(review.getByText('0.015%', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: '주문', exact: true }).click()
  const retry = page.getByRole('button', { name: '매수 주문 다시 보내기', exact: true })
  await expect(page.getByRole('alert')).toContainText('주문 버튼을 다시 눌러 결과를 확인해 주세요.', { timeout: 10_000 })
  await expect(review).toHaveCount(0)
  await expect(retry).toBeFocused()
  await expect(retry).toBeInViewport({ ratio: 0.99 })
  await page.reload();await retry.click()
  await expect(retry).toHaveCount(0)
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.getByRole('tabpanel', { name: '주문 내역' }).getByText('부분 체결 잔량 취소', { exact: true })).toBeVisible()
  expect(f.submitted).toHaveLength(4);expect(new Set(f.submitted.map(body => JSON.stringify(body))).size).toBe(1);expect(f.submitted[0]).toMatchObject({quantity:'1',mode:'simulation',type:'market',timeInForce:'IOC'});expect(f.orders).toHaveLength(1)
  await expect.poll(()=>page.evaluate(id=>sessionStorage.getItem(`orne:personal:pending:${id}`),member.id)).toBeNull()
})
test('live member socket sends the order over the websocket and rereads on pushed notices', async ({ page }) => {
  const f = await fixture(page)
  // The server may still name a stop-loss; the screen neither shows nor asks for one.
  const exit = { id: 'e1', orderId: 'c0000000-0000-0000-0000-000000000002', stopLoss: '95', takeProfit: null, status: 'armed' }
  let exitReads = 0
  page.on('request', request => { if (request.url().includes('/exit-orders')) exitReads++ })
  await page.route(`${api}/site-status`, route => route.fulfill({ json: { items: [], nextBefore: null, status: 'unavailable', reasons: [], capabilities: { privateSocket: 1, socketOrders: 1 } } }))
  let valuationReads = 0
  await page.route(url => url.pathname.endsWith('/me/personal-account/valuation'), route => { valuationReads++; return route.fallback() })
  const frames: { type: string; id?: string; token?: string; topics?: string[]; scope?: string; order?: Record<string, string> }[] = []
  let send: (frame: unknown) => void = () => {}
  await page.routeWebSocket(/\/api\/v1\/ws$/, ws => {
    send = frame => ws.send(JSON.stringify(frame))
    send({ v: 1, type: 'hello', seq: 1, data: {} })
    ws.onMessage(raw => {
      const frame = JSON.parse(String(raw)) as (typeof frames)[number]
      frames.push(frame)
      if (frame.type === 'order.place' && frame.order) {
        const order = { ...frame.order, id: 'c0000000-0000-0000-0000-000000000002', side: frame.order.side.toUpperCase(), status: 'filled', filledQuantity: frame.order.quantity, remainingQuantity: '0', cancelledQuantity: '0', inputAmount: null, createdAt: new Date().toISOString(), reason: null }
        f.orders.push(order)
        return send({ v: 1, type: 'order.ack', re: frame.id, data: { order, tradeIds: [], exitOrder: exit } })
      }
      if (frame.type !== 'logout') send({ v: 1, type: 'ok', re: frame.id, op: frame.type })
    })
  })
  await page.goto('/practice')
  await expect.poll(() => frames.map(frame => frame.type)).toEqual(['auth', 'private.subscribe'])
  expect(frames[0].token?.length).toBeGreaterThan(10)
  expect(frames[1].topics).toEqual(['personal'])
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  const review = page.getByRole('dialog', { name: '삼성전자 1주를 시장가로 매수할까요?' })
  await review.getByRole('button', { name: '주문', exact: true }).click()
  await expect(review).toHaveCount(0)
  const placed = frames.find(frame => frame.type === 'order.place')
  expect(placed).toMatchObject({ scope: 'personal', order: { quantity: '1', mode: 'simulation', type: 'market', timeInForce: 'IOC' } })
  // The REST order endpoint stays unused while the socket is live.
  expect(f.submitted).toHaveLength(0)
  await expect.poll(() => page.evaluate(id => sessionStorage.getItem(`orne:personal:pending:${id}`), member.id)).toBeNull()
  await page.waitForTimeout(500)
  const before = valuationReads
  send({ v: 1, type: 'private', topic: 'personal', event: 'exit', data: { exitOrder: exit } })
  await page.waitForTimeout(500)
  expect(valuationReads).toBe(before)
  send({ v: 1, type: 'private', topic: 'personal', event: 'fill', data: { order: f.orders[0], tradeIds: [] } })
  await expect.poll(() => valuationReads).toBeGreaterThan(before)
  await page.getByRole('tab', { name: '주문 내역', exact: true }).click()
  await expect(page.getByRole('button', { name: '삼성전자 매수 체결 상세' })).toBeVisible()
  await expect(page.getByRole('main').getByText(/손절|익절/)).toHaveCount(0)
  expect(exitReads).toBe(0)
})
test('stale execution FX asks the user to retry and leaves no pending order', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/orders`, route => route.fulfill({ status: 409, json: { code: 'EXECUTION_FX_STALE' } }))
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('환율 갱신을 기다리고 있어요. 잠시 후 다시 주문해 주세요.')
  await expect(ticket.getByLabel('수량', { exact: true })).toHaveValue('1')
  await page.getByRole('tab', { name: '주문 내역', exact: true }).click()
  await expect(page.getByText('주문 내역이 없습니다.', { exact: true })).toBeVisible()
})

test('a halted instrument explains itself once and leaves no pending order', async ({ page }) => {
  await fixture(page)
  let sent = 0
  await page.route(`${api}/me/personal-account/orders`, route => { sent++; return route.fulfill({ status: 409, json: { code: 'MARKET_HALTED' } }) })
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('지금은 거래가 정지된 종목이에요. 걸어 둔 주문은 취소할 수 있어요.')
  // Longer than the first quiet resend would take.
  await page.waitForTimeout(1500)
  expect(sent).toBe(1)
  await expect(ticket.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('orne:personal:pending:')))).toEqual([])
})

test('zero-fee personal orders omit fee labels from entry through submission', async ({ page }, testInfo) => {
  const f = await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({
    json: { items: [{ ...product, currency: 'KRW', feeRate: '0.0000', minNotional: '1000' }], nextCursor: null },
  }))
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  const buy = ticket.getByRole('button', { name: '매수 주문', exact: true })
  const minimum = ticket.locator('.terminal-estimate #personal-minimum-order')
  await expect(minimum.getByText('최소 주문금액', { exact: true })).toBeVisible()
  await expect(minimum.getByText('1,000원', { exact: true })).toBeVisible()
  await ticket.getByLabel('주문가격 (원)', { exact: true }).fill('400')
  await expect(page.getByRole('alert')).toHaveText('최소 주문금액 1000 이상으로 주문해 주세요.')
  await expect(buy).toBeDisabled()
  await expect(ticket).not.toContainText('수수료')
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await buy.click()
  const review = page.getByRole('dialog', { name: '삼성전자 1주를 시장가로 매수할까요?' })
  await expect(review).toBeVisible()
  await expect(review.locator('.personal-order-review-body')).toBeEmpty()
  await expect(review.getByRole('button', { name: '주문', exact: true })).toBeEnabled()
  const backdrop = await review.evaluate(dialog => {
    const style = getComputedStyle(dialog, '::backdrop')
    return { color: style.backgroundColor, filter: style.backdropFilter }
  })
  expect(backdrop).toEqual({ color: 'color(srgb 0 0 0 / 0.22)', filter: 'none' })
  await page.screenshot({ path: testInfo.outputPath('market-review.png') })
  await page.keyboard.press('Escape')
  await expect(review).not.toBeVisible()
  await expect(buy).toBeFocused()
  expect(f.submitted).toHaveLength(0)

  await ticket.getByRole('button', { name: '금액으로', exact: true }).click()
  await ticket.getByLabel('매수 금액 (원)', { exact: true }).fill('1000')
  await expect(ticket).not.toContainText('수수료')
  await buy.click()
  const amountReview = page.getByRole('dialog', { name: '삼성전자 1,000원까지 시장가로 매수할까요?' })
  await expect(amountReview).toBeVisible()
  await expect(amountReview).not.toContainText('수수료')
  await amountReview.getByRole('button', { name: '주문', exact: true }).click()
  await expect(amountReview).not.toBeVisible()
  await expect(ticket.getByRole('status')).toHaveCount(0)
  await expect(ticket).not.toContainText('수수료')
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.getByRole('tabpanel', { name: '주문 내역' })).toContainText('금액 상한 1,000원')
  expect(f.submitted).toMatchObject([{ amount: '1000', type: 'market' }])
})
test('limit sell honors available quantity and cancel sends an empty body',async({page})=>{
  const f=await fixture(page);await page.goto('/practice');await page.getByRole('button',{name:'매도',exact:true}).click();await page.getByRole('button',{name:'지정가',exact:true}).click()
  const price = page.getByLabel('주문가격 (USDT)',{exact:true})
  const quantity = page.getByLabel('수량',{exact:true})
  const sell = page.getByRole('button',{name:'매도 주문',exact:true})
  await price.fill('101.123456789012345678');await quantity.fill('2');await expect(sell).toBeDisabled()
  await quantity.fill('1.25');await sell.click()
  const review = page.getByRole('dialog', { name: '삼성전자 1.25주를 매도할까요?' })
  await expect(review.getByText('101.123456789012345678 USDT', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: '취소하기', exact: true }).click()
  await expect(review).not.toBeVisible()
  await expect(sell).toBeFocused()
  await expect(price).toHaveValue('101.123456789012345678')
  await expect(quantity).toHaveValue('1.25')
  expect(f.submitted).toHaveLength(0)
  await sell.click()
  await review.getByRole('button', { name: '주문', exact: true }).click()
  await expect(review).not.toBeVisible()
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  await expect(ticket.getByRole('status')).toHaveCount(0)
  await expect(ticket).not.toContainText(/접수 수량|주문번호/)
  await page.getByRole('tab',{name:'주문 내역',exact:true}).click()
  await expect(page.getByRole('tabpanel', { name: '주문 내역' }).getByText('대기 중', { exact: true })).toBeVisible()
  await page.getByRole('button',{name:'주문 취소',exact:true}).click();await expect.poll(f.cancels).toBe(1)
  expect(f.submitted[0]).toMatchObject({side:'sell',type:'limit',timeInForce:'GTC',quantity:'1.25',limitPrice:'101.123456789012345678'})
  await expect(page.getByRole('button',{name:'주문 취소',exact:true})).toHaveCount(0)
})
test('empty product registry never enables a fixture order',async({page})=>{
  const f=await fixture(page,{empty:true});await page.goto('/practice');await expect(page.getByText('등록된 거래 상품이 없습니다.')).toBeVisible();await expect(page.getByRole('button',{name:'매수 주문'})).toBeDisabled();expect(f.submitted).toHaveLength(0)
})

test('an unreadable pending record is dropped from the order button instead of locking the ticket',async({page})=>{
  const f=await fixture(page);await page.goto('/practice')
  await page.evaluate(id=>sessionStorage.setItem(`orne:personal:pending:${id}`,'{broken'),member.id);await page.reload()
  const form=page.getByRole('form',{name:'개인 모의매매 주문'})
  await expect(page.getByRole('alert')).toContainText('이전 주문 정보를 읽지 못했어요.')
  await form.getByRole('button',{name:'주문 내역 다시 확인',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'주문 내역을 새로 불러왔어요.'})).toBeVisible()
  // The unlocked ticket takes input again; a market order needs no price to be ready.
  await form.getByRole('button',{name:'시장가',exact:true}).click()
  await expect(form.getByRole('button',{name:'매수 주문',exact:true})).toBeEnabled()
  await expect.poll(()=>page.evaluate(id=>sessionStorage.getItem(`orne:personal:pending:${id}`),member.id)).toBeNull()
  expect(f.submitted).toHaveLength(0)
})

test('amount market buy preserves fee-inclusive cap and replays exactly after a lost response',async({page})=>{
  const f=await fixture(page,{lost:true});await page.goto('/practice')
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByRole('button',{name:'금액으로',exact:true}).click()
  const cap='200.030000000000000001'
  await page.getByLabel('매수 금액 (수수료 포함 · USDT)',{exact:true}).fill(cap)
  await page.getByRole('button',{name:'매수 주문',exact:true}).click()
  const review = page.getByRole('dialog', { name: `삼성전자 ${cap} USDT까지 시장가로 매수할까요?` })
  await expect(review.getByText('수수료 포함 한도이며, 수량은 주문 조건에 따라 확정돼요.', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: '주문', exact: true }).click()
  await expect(page.getByRole('button',{name:'매수 주문 다시 보내기',exact:true})).toBeVisible({ timeout: 10_000 })
  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: `이전 매수 주문(금액 상한 ${cap})` })).toBeVisible()
  await expect(page.getByRole('form', { name: '개인 모의매매 주문' })).not.toContainText('주문번호')
  await page.getByRole('button',{name:'매수 주문 다시 보내기',exact:true}).click()
  await page.getByRole('tab', { name: '주문 내역' }).click()
  await expect(page.getByRole('tabpanel', { name: '주문 내역' })).toContainText(`금액 상한 ${cap} USDT`)
  await expect(page.getByRole('button', { name: '매수 주문 다시 보내기' })).toHaveCount(0)
  expect(f.submitted).toHaveLength(4);expect(new Set(f.submitted.map(body => JSON.stringify(body))).size).toBe(1)
  expect(f.submitted[0]).toMatchObject({amount:cap,side:'buy',type:'market',timeInForce:'IOC',mode:'simulation'})
  expect(f.submitted[0]).not.toHaveProperty('quantity');expect(f.orders).toHaveLength(1)
})

test('amount limit buy uses the product fee and step; selling remains quantity-only',async({page})=>{
  const f=await fixture(page);await page.goto('/practice')
  await page.getByRole('button',{name:'금액으로',exact:true}).click()
  await page.getByRole('button',{name:'지정가',exact:true}).click()
  await page.getByLabel('주문가격 (USDT)',{exact:true}).fill('100')
  const amount=page.getByLabel('매수 금액 (수수료 포함 · USDT)',{exact:true})
  const totals = page.getByRole('form', { name: '개인 모의매매 주문' }).locator('.terminal-estimate')
  await expect(totals.getByText('예상 수량', { exact: true })).toHaveCount(0)
  await amount.fill('0.1');await expect(page.getByRole('button',{name:'매수 주문'})).toBeDisabled()
  await amount.fill('10002');await expect(page.getByRole('button',{name:'매수 주문'})).toBeEnabled()
  await amount.fill('10003');await expect(page.getByRole('button',{name:'매수 주문'})).toBeDisabled()
  await amount.fill('200.03')
  const quantityRow = totals.locator('div:nth-last-child(2)')
  await expect(quantityRow.locator('dt')).toHaveText('예상 수량')
  await expect(quantityRow.locator('dd')).toHaveText('2주')
  await expect(totals.locator('div:last-child dt')).toHaveText('주문금액')
  await page.getByRole('button',{name:'매도',exact:true}).click()
  await expect(page.getByLabel('수량',{exact:true})).toBeVisible();await expect(amount).toHaveCount(0)
  await page.getByRole('button',{name:'매수',exact:true}).click()
  await page.getByRole('button',{name:'매수 주문',exact:true}).click()
  const review = page.getByRole('dialog', { name: '삼성전자 200.03 USDT까지 매수할까요?' })
  await expect(review.getByText('100 USDT', { exact: true })).toBeVisible()
  await expect(review.getByText('2주', { exact: true })).toBeVisible()
  await page.screenshot({path:'/tmp/orne-personal-amount-review.png'})
  await review.getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(()=>f.submitted.length).toBe(1)
  expect(f.submitted[0]).toMatchObject({amount:'200.03',side:'buy',type:'limit',timeInForce:'GTC',limitPrice:'100'})
  expect(f.submitted[0]).not.toHaveProperty('quantity')
})

test('polling updates the selected order page without resetting drafts and pauses while hidden',async({page})=>{
  await page.clock.install()
  const f=await fixture(page)
  let requests=0,filled=false
  const order=(sequence:number,status:string)=>({id:String(sequence),sequence,clientKey:String(sequence),productId:product.id,side:'BUY',type:'limit',status,reason:null,quantity:'1',filledQuantity:status==='filled'?'1':'0',remainingQuantity:status==='filled'?'0':'1',cancelledQuantity:'0',limitPrice:'100',createdAt:'2026-11-05T10:00:00Z'})
  await page.route(`${api}/me/personal-account/orders?**`,route=>{
    requests++
    const params = new URL(route.request().url()).searchParams
    expect(params.get('sort')).toBe('desc')
    const limit = Number(params.get('limit'))
    const after = Number(params.get('after') ?? Infinity)
    const candidates = Array.from({ length: 6 }, (_, index) => order(6 - index, index === 5 && filled ? 'filled' : 'open')).filter(item => item.sequence < after)
    const items = candidates.slice(0, limit)
    return route.fulfill({ json: { items, nextCursor: candidates.length > limit ? items.at(-1)?.sequence : null } })
  })
  await page.goto('/practice')
  await page.getByRole('tab',{name:'주문 내역',exact:true}).click()
  const pagination = page.getByRole('navigation', { name: '주문 내역 페이지' })
  await pagination.getByRole('button', { name: '다음' }).click()
  await expect(pagination.locator('[aria-current=page]')).toHaveText('2 페이지')
  await expect(page.getByRole('button',{name:'주문 취소',exact:true})).toHaveCount(1)
  await page.getByLabel('수량',{exact:true}).fill('1.23')
  await page.getByRole('tab',{name:'보유 종목',exact:true}).click()
  filled=true
  await page.clock.fastForward(16000)
  await page.getByRole('tab',{name:'주문 내역',exact:true}).click()
  await expect(page.getByRole('tabpanel').getByRole('button', { name: /체결 상세/ })).toHaveCount(1)
  await expect(page.getByRole('tabpanel').getByText('전량 체결', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button',{name:'주문 취소',exact:true})).toHaveCount(0)
  await expect(page.getByLabel('수량',{exact:true})).toHaveValue('1.23')
  await expect(pagination.locator('[aria-current=page]')).toHaveText('2 페이지')
  filled=false
  await page.clock.fastForward(16000)
  await expect(page.getByRole('button',{name:'주문 취소',exact:true})).toHaveCount(1)
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))})
  const prior=requests
  await page.clock.fastForward(31000);expect(requests).toBe(prior)
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'))})
  await expect.poll(()=>requests).toBeGreaterThan(prior)
  expect(f.submitted).toHaveLength(0)
})

test('failed order page retries only that page without duplicate rows',async({page})=>{
  await fixture(page)
  let fail=true
  const order=(sequence:number)=>({id:String(sequence),sequence,productId:product.id,side:'BUY',type:'market',status:'filled',currency:'USDT',quantity:sequence===1?'2.22':sequence===6?'1.11':'1',filledQuantity:'1',remainingQuantity:'0',cancelledQuantity:'0',createdAt:'2026-11-05T10:00:00Z'})
  await page.route(`${api}/me/personal-account/orders?**`,route=>{
    const params = new URL(route.request().url()).searchParams
    const limit = Number(params.get('limit'))
    const after = Number(params.get('after') ?? Infinity)
    if(params.has('after') && fail)return route.fulfill({status:503,json:{code:'TEMPORARY'}})
    const candidates = Array.from({ length: 6 }, (_, index) => order(6 - index)).filter(item => item.sequence < after)
    const items = candidates.slice(0, limit)
    return route.fulfill({ json: { items, nextCursor: candidates.length > limit ? items.at(-1)?.sequence : null } })
  })
  await page.goto('/practice');await page.getByRole('tab',{name:'주문 내역',exact:true}).click();await expect(page.getByRole('tabpanel').getByTitle('1.11',{exact:true})).toHaveCount(1)
  const pagination = page.getByRole('navigation', { name: '주문 내역 페이지' })
  await pagination.getByRole('button', { name: '다음' }).click()
  await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByRole('tabpanel').getByTitle('1.11',{exact:true})).toHaveCount(0)
  fail=false
  await page.getByRole('button',{name:'다시 불러오기',exact:true}).click()
  await expect(page.getByRole('tabpanel').getByTitle('2.22',{exact:true})).toHaveCount(1)
  await expect(page.getByRole('tabpanel').getByTitle('1.11',{exact:true})).toHaveCount(0)
  await pagination.getByRole('button', { name: '이전' }).click()
  await expect(page.getByRole('tabpanel').getByTitle('1.11',{exact:true})).toHaveCount(1)
})

test('order history reads five newest orders per page with a descending cursor and the server product filter', async ({ page }) => {
  await page.clock.install()
  await fixture(page)
  const nvda = { ...product, id: 'b0000000-0000-0000-0000-000000000002', marketId: 'binance-nvda' }
  const soxl = { ...product, id: 'b0000000-0000-0000-0000-000000000003', marketId: 'binance-soxl' }
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [product, nvda, soxl], nextCursor: null } }))
  const orders = Array.from({ length: 119 }, (_, index) => ({
    id: `order-${index + 1}`, sequence: index + 1, productId: index >= 100 && index % 2 === 0 ? nvda.id : product.id,
    side: 'BUY', type: 'limit', status: 'open', quantity: String(index + 1), limitPrice: '100',
    filledQuantity: '0', remainingQuantity: '1', cancelledQuantity: '0', createdAt: '2026-11-05T10:00:00Z',
  }))
  const requests: Record<string, string>[] = []
  await page.route(`${api}/me/personal-account/orders?**`, route => {
    const params = new URL(route.request().url()).searchParams
    requests.push(Object.fromEntries(params))
    const after = Number(params.get('after') ?? Infinity)
    const limit = Number(params.get('limit'))
    const productId = params.get('productId')
    const candidates = orders.filter(order => order.sequence < after && (!productId || order.productId === productId)).sort((a, b) => b.sequence - a.sequence)
    const items = candidates.slice(0, limit)
    return route.fulfill({ json: { items, nextCursor: candidates.length > limit ? items.at(-1)?.sequence : null } })
  })

  await page.goto('/practice')
  await page.getByRole('tab', { name: '주문 내역' }).click()
  const panel = page.getByRole('tabpanel', { name: '주문 내역' })
  const entries = panel.getByRole('listitem')
  const filter = panel.getByRole('combobox', { name: '주문 종목' })
  const pagination = panel.getByRole('navigation', { name: '주문 내역 페이지' })
  await expect(entries).toHaveCount(5)
  await expect(entries.first().getByTitle('119', { exact: true })).toBeVisible()
  await expect(entries.last().getByTitle('115', { exact: true })).toBeVisible()
  orders.push({ ...orders[118], id: 'order-120', sequence: 120, quantity: '120' })
  await page.clock.fastForward(16000)
  await expect(entries.first().getByTitle('120', { exact: true })).toBeVisible()
  await expect(entries.last().getByTitle('116', { exact: true })).toBeVisible()
  await pagination.getByRole('button', { name: '다음' }).click()
  await expect(entries.first().getByTitle('115', { exact: true })).toBeVisible()
  await expect(entries.last().getByTitle('111', { exact: true })).toBeVisible()

  await filter.selectOption(nvda.id)
  await expect(pagination.locator('[aria-current=page]')).toHaveText('1 페이지')
  await expect(entries).toHaveCount(5)
  await expect(entries.filter({ hasText: '엔비디아' })).toHaveCount(5)
  await expect(entries.first().getByTitle('120', { exact: true })).toBeVisible()
  await expect(entries.last().getByTitle('113', { exact: true })).toBeVisible()
  await pagination.getByRole('button', { name: '다음' }).click()
  await expect(entries).toHaveCount(5)
  await expect(entries.first().getByTitle('111', { exact: true })).toBeVisible()
  await expect(entries.last().getByTitle('103', { exact: true })).toBeVisible()
  await pagination.getByRole('button', { name: '다음' }).click()
  await expect(entries).toHaveCount(1)
  await expect(entries.first().getByTitle('101', { exact: true })).toBeVisible()
  await expect(pagination.getByRole('button', { name: '다음' })).toBeDisabled()

  await filter.selectOption(soxl.id)
  await expect(panel.getByText('이 종목의 주문 내역이 없습니다.')).toBeVisible()
  await filter.selectOption('')
  await expect(entries.first().getByTitle('120', { exact: true })).toBeVisible()
  const first = { limit: '5', sort: 'desc' }
  expect(requests).toEqual([
    first,
    first,
    { ...first, after: '116' },
    { ...first, productId: nvda.id },
    { ...first, productId: nvda.id, after: '113' },
    { ...first, productId: nvda.id, after: '103' },
    { ...first, productId: soxl.id },
    first,
  ])
})

const receiptId = 'e0000000-0000-0000-0000-000000000001'
const detail = {
  id: receiptId, instrumentId: 'binance:SAMSUNGUSDT', marketId: 'binance-samsung', side: 'SELL',
  quantity: '1', notional: '110.000000000000000001', fee: '0.11', currency: 'USDT', unit: 'quoted_contract_unit',
  executedAt: '2026-11-05T10:00:00Z', allocatedCost: '100', allocatedBuyFee: '0.1',
  realizedGross: '10.000000000000000001', realizedNet: '9.790000000000000001', remainingQuantity: '1', remainingCost: '100', remainingBuyFee: '0.1',
  fills: [{ price: '110.000000000000000001', quantity: '1', notional: '110.000000000000000001' }],
}
const historicalFx = { tradeId: receiptId, status: 'available', reason: null, method: 'direct_midpoint_reference', rate: '1400', marketId: 'upbit-usdt-krw', sourceAt: '2026-11-05T09:59:59Z', receivedAt: '2026-11-05T09:59:59.1Z', remainingBasisKrw: '130130', realizedNetKrw: '23716.5000000000000014', realizedAssetPnlKrw: '13706.0000000000000014', realizedFxPnlKrw: '10010' }
const receiptOrder = { id: 'c0000000-0000-0000-0000-000000000001', productId: product.id, side: 'SELL', type: 'limit', status: 'filled', currency: 'USDT', quantity: '1', filledQuantity: '1', remainingQuantity: '0', cancelledQuantity: '0', limitPrice: '110', createdAt: '2026-11-05T09:59:00Z' }

async function routeOrderReceipt(page: Page, order: typeof receiptOrder, tradeIds: string[]) {
  await page.route(`${api}/me/personal-account/orders/${order.id}`, route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { order, tradeIds } })
  })
}

test('personal receipt loads only on request and preserves native and historical FX realized amounts', async ({ page }) => {
  const f = await fixture(page)
  const earlierId = 'e0000000-0000-0000-0000-000000000002'
  const order = { ...receiptOrder, quantity: '2', filledQuantity: '2' }
  f.orders.push(order)
  await routeOrderReceipt(page, order, [earlierId, receiptId])
  let reads = 0
  let tradeListReads = 0
  await page.route(`${api}/me/personal-account/trades?**`, route => {
    tradeListReads++
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
  const earlier = { ...detail, id: earlierId, notional: '111.5', fills: [
    { price: '110.000000000000000001', quantity: '0.5', notional: '55.0000000000000000005' },
    { price: '112.999999995', quantity: '0.500000005', notional: '56.4999999999999999995' },
  ] }
  await page.route(`${api}/me/personal-account/trades/${earlierId}**`, route => route.fulfill({ json: route.request().url().endsWith('/reporting') ? { ...historicalFx, tradeId: earlierId } : earlier }))
  await page.route(`${api}/me/personal-account/trades/${receiptId}**`, route => {
    reads++; expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: route.request().url().endsWith('/reporting') ? historicalFx : detail })
  })
  await page.goto('/practice'); await page.getByRole('tab', { name: '주문 내역', exact: true }).click(); await expect(page.getByRole('button', { name: '삼성전자 매도 체결 상세' })).toBeVisible()
  expect(reads).toBe(0)
  await page.getByRole('button', { name: '삼성전자 매도 체결 상세' }).click()
  const dialog = page.getByRole('dialog', { name: '체결 상세' })
  await expect(dialog.getByLabel('체결 내역').getByText('체결가', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: '삼성전자 매도' })).toBeVisible()
  await expect(dialog.getByLabel('체결 내역').getByTitle(detail.notional).first()).toHaveText('110.000000000000000001 USDT')
  await expect(dialog.getByText('1주', { exact: true }).first()).toBeVisible()
  await expect(dialog).not.toContainText('quoted_contract_unit')
  await expect(dialog.getByRole('button', { name: '기록 새로고침' })).toHaveCount(0)
  await expect(dialog.getByTitle('9.790000000000000001')).toHaveText('+9.790000000000000001 USDT')
  await expect(dialog.getByTitle('23716.5000000000000014')).toBeHidden()
  await dialog.getByText('적용 환율 및 원화 손익', { exact: true }).click()
  await expect(dialog.getByTitle('23716.5000000000000014')).toHaveText('+23,717원')
  await expect(dialog).toContainText('환율 손익'); await expect(dialog.getByTitle('10010')).toBeVisible()
  await expect(dialog).toContainText('upbit-usdt-krw')
  await expect(dialog.getByRole('table', { includeHidden: true })).toBeHidden()
  const trades = dialog.getByRole('group', { name: '체결 건' })
  await expect(trades).toContainText('2 / 2'); await expect(trades.getByRole('button', { name: '다음 체결' })).toBeDisabled()
  await trades.getByRole('button', { name: '이전 체결' }).click(); await expect(trades).toContainText('1 / 2')
  await expect(dialog.getByText('평균 체결가', { exact: true })).toBeVisible()
  await expect(dialog.getByLabel('체결 내역').getByTitle('111.5').first()).toHaveText('111.5 USDT')
  await dialog.getByText('호가별 체결 내역', { exact: true }).click()
  await expect(dialog.getByRole('table').getByTitle('110.000000000000000001')).toHaveText('110 USDT')
  await expect(dialog.getByRole('row').last().getByTitle('0.500000005')).toHaveText('0.50000001주')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  expect(tradeListReads).toBe(0)
  expect(f.submitted).toHaveLength(0); expect(f.opens()).toBe(0)
  await dialog.getByRole('button', { name: '닫기', exact: true }).click(); await expect(dialog).toHaveCount(0)
})

test('personal FX absence and request failure never become zero or use current FX', async ({ page }) => {
  const f = await fixture(page)
  f.orders.push(receiptOrder)
  await routeOrderReceipt(page, receiptOrder, [receiptId])
  let mode = 'missing'
  await page.route(`${api}/me/personal-account/trades/${receiptId}**`, route => {
    if (!route.request().url().endsWith('/reporting')) return route.fulfill({ json: detail })
    if (mode === 'error') return route.fulfill({ status: 503, json: { code: 'TEMPORARY' } })
    return route.fulfill({ json: mode === 'available' ? historicalFx : { ...historicalFx, status: mode === 'basis' ? 'available' : 'unavailable', rate: mode === 'basis' ? '1400' : null, remainingBasisKrw: null, realizedNetKrw: null, realizedAssetPnlKrw: null, realizedFxPnlKrw: null, method: null, sourceAt: null, receivedAt: null } })
  })
  await page.goto('/practice'); await page.getByRole('tab', { name: '주문 내역', exact: true }).click(); await page.getByRole('button', { name: '삼성전자 매도 체결 상세' }).click()
  const dialog = page.getByRole('dialog', { name: '체결 상세' })
  const disclosure = dialog.getByText('적용 환율 및 원화 손익', { exact: true })
  const reopen = async () => {
    await dialog.getByRole('button', { name: '닫기', exact: true }).click()
    await page.getByRole('button', { name: '삼성전자 매도 체결 상세' }).click()
    await disclosure.click()
  }
  await disclosure.click()
  await expect(dialog.getByText('당시 환율 기록이 없어요.')).toBeVisible()
  await expect(dialog.locator('[aria-label="원화 손익"]').getByText('—', { exact: true })).toHaveCount(4)
  await expect(dialog.getByTitle('9.790000000000000001')).toBeVisible()
  mode = 'available'; await reopen()
  await expect(dialog.getByTitle('23716.5000000000000014')).toBeVisible()
  mode = 'error'; await reopen()
  await expect(dialog.getByRole('alert')).toBeVisible(); await expect(dialog.getByTitle('23716.5000000000000014')).toHaveCount(0)
  await expect(dialog.getByTitle('9.790000000000000001')).toBeVisible()
  mode = 'basis'; await dialog.getByRole('button', { name: '다시 확인' }).click()
  await expect(dialog).toContainText('과거 매수분의 원화 원가가 없어')
  await expect(dialog.getByTitle('1400')).toBeVisible()
})

test('purchase receipt shows acquisition evidence without claiming realized sale profit', async ({ page }) => {
  const f = await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({
    json: { items: [{ ...product, currency: 'USD', priceTick: '0.001', quantityStep: '0.00001' }], nextCursor: null },
  }))
  const order = { ...receiptOrder, side: 'BUY', currency: 'USD' }
  f.orders.push(order)
  await routeOrderReceipt(page, order, [receiptId])
  const buy = { ...detail, side: 'BUY', currency: 'USD', notional: '110.125', remainingQuantity: '1.23455000', fee: '0', realizedNet: '0', realizedGross: '0', allocatedCost: '0', allocatedBuyFee: '0', fills: [{ price: '110.125', quantity: '1', notional: '110.125' }] }
  await page.route(`${api}/me/personal-account/trades/${receiptId}**`, route => route.fulfill({ json: route.request().url().endsWith('/reporting') ? { ...historicalFx, realizedNetKrw: '0', realizedAssetPnlKrw: '0', realizedFxPnlKrw: '0', rate: '1400.12345' } : buy }))
  await page.goto('/practice'); await page.getByRole('tab', { name: '주문 내역', exact: true }).click(); await page.getByRole('button', { name: '삼성전자 매수 체결 상세' }).click()
  const dialog = page.getByRole('dialog', { name: '체결 상세' })
  await expect(dialog.getByLabel('체결 내역').getByText('$110.125', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: '삼성전자 매수' })).toBeVisible()
  await expect(dialog.getByLabel('체결 내역').getByTitle('110.125').first()).toHaveText('$110.13')
  await expect(dialog.getByText('수수료', { exact: true })).toHaveCount(0)
  await expect(dialog.getByTitle('1400.12345')).toBeHidden()
  await expect(dialog.getByText('체결 후 보유 수량', { exact: true })).toBeVisible()
  await expect(dialog.getByText('남은 보유분 원화 원가', { exact: true })).toBeVisible()
  await expect(dialog.getByTitle('1.23455000')).toHaveText('1.2345주')
  await dialog.getByText('적용 환율', { exact: true }).click()
  await expect(dialog.getByTitle('1400.12345')).toHaveText('1,400.1235원')
  await dialog.screenshot({ path: '/tmp/orne-personal-receipt-after.png' })
  await page.setViewportSize({ width: 1024, height: 800 })
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(dialog).not.toContainText('실현 손익'); await expect(dialog).not.toContainText('매도분 원가')
})

test('frozen order price filters block invalid prices and small buys but allow owned sales', async ({ page }) => {
  const f = await fixture(page, { filters: true }); await page.goto('/practice')
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('1')
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100.01')
  await expect(page.getByRole('alert')).toContainText('0.05 단위')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100')
  await page.getByLabel('수량', { exact: true }).fill('0.1')
  await expect(page.getByRole('alert')).toContainText('최소 주문금액 50 이상')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await expect(page.getByRole('button', { name: '매도 주문', exact: true })).toBeEnabled()
  expect(f.submitted).toHaveLength(0)
  await page.getByRole('button', { name: '매도 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.submitted.length).toBe(1)
  expect(f.submitted[0]).toMatchObject({ quantity: '0.1', limitPrice: '100', side: 'sell' })
})

test('quantity limits follow the order method without rewriting the draft', async ({ page }) => {
  const f = await fixture(page, { quantities: true }); await page.goto('/practice')
  await page.getByRole('button', { name: '시장가', exact: true }).click()
  await page.getByLabel('수량', { exact: true }).fill('3')
  await expect(page.getByRole('alert')).toContainText('시장가 최대 주문 수량 2 이하')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100')
  await expect(page.getByRole('button', { name: '매수 주문', exact: true })).toBeEnabled()
  await expect(page.getByLabel('수량', { exact: true })).toHaveValue('3')
  await page.getByLabel('수량', { exact: true }).fill('0.4')
  await expect(page.getByRole('alert')).toContainText('지정가 최소 주문 수량 0.5 이상')
  await page.getByRole('button', { name: '매도', exact: true }).click()
  await expect(page.getByRole('button', { name: '매도 주문', exact: true })).toBeEnabled()
  expect(f.submitted).toHaveLength(0)
})

test('quantity shortcuts add exact amounts within the method and available sell limits', async ({ page }) => {
  const f = await fixture(page, { quantities: true })
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  const quantity = ticket.getByLabel('수량', { exact: true })
  const shortcuts = ticket.getByRole('group', { name: '수량 빠르게 추가' })
  const add = (increment: number) => shortcuts.getByRole('button', { name: `+${increment} 수량 더하기` })
  const increments = [1, 3, 5, 10]

  await quantity.fill('1.01')
  await add(3).click()
  await add(5).click()
  await add(10).click()
  await expect(quantity).toHaveValue('19.01')
  await ticket.getByRole('button', { name: '시장가', exact: true }).click()
  await expect(add(1)).toBeDisabled()
  await quantity.fill('')
  await add(1).click()
  await add(1).click()
  await expect(quantity).toHaveValue('2')
  await expect(add(1)).toBeDisabled()

  await ticket.getByRole('button', { name: '금액으로', exact: true }).click()
  await expect(shortcuts).toHaveCount(0)
  await ticket.getByRole('button', { name: '매도', exact: true }).click()
  await quantity.fill('0.5')
  await add(1).click()
  await expect(quantity).toHaveValue('1.5')
  for (const increment of increments) await expect(add(increment)).toBeDisabled()
  await expect(ticket.getByRole('button', { name: '매도 주문' })).toBeEnabled()
  expect(f.submitted).toHaveLength(0)

  // A phone opens the instrument on its own page and the ticket in a bottom sheet.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: /SAMSUNG/ }).first().click()
  await expect(page).toHaveURL(/[?&]market=binance-samsung/)
  await page.getByRole('group', { name: '주문하기' }).getByRole('button', { name: '매도' }).click()
  await quantity.fill('1.5')
  await shortcuts.scrollIntoViewIfNeeded()
  const inputBox = requiredFixture((await quantity.boundingBox()))
  const buttons = await Promise.all(increments.map(async increment => requiredFixture((await add(increment).boundingBox()))))
  expect(buttons[0].y).toBeGreaterThan(inputBox.y + inputBox.height)
  for (const button of buttons) {
    expect(button.y).toBe(buttons[0].y)
    expect(button.x).toBeGreaterThanOrEqual(0)
    expect(button.x + button.width).toBeLessThanOrEqual(390)
  }
  await ticket.getByRole('button', { name: '매수', exact: true }).click()
  await ticket.getByRole('button', { name: '수량으로', exact: true }).click()
  await ticket.getByRole('button', { name: '지정가', exact: true }).click()
  await add(3).click()
  await expect(quantity).toHaveValue('4.5')
})

test('default limit order snapshots the selected product price only when clicked', async ({ page }) => {
  const f = await fixture(page)
  await mockDomesticStocks(page, () => ({ SAMSUNG: { value: '195000' } }))
  await mockDomesticStockStream(page, () => ({ SAMSUNG: { value: '195000' } }))
  const samsung = { ...product, currency: 'KRW', priceTick: '1' }
  const nvidia = { ...product, id: 'nvidia', marketId: 'binance-nvda', assetId: 'NVDA', currency: 'USD', priceTick: '0.01' }
  let samsungPrice = '198765.48'
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [samsung, nvidia], nextCursor: null } }))
  await page.route(`${api}/instruments/reference-prices?**`, route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item')
    return route.fulfill({ json: { items: keys.map(key => {
      const currency = key.split('|')[1]
      const value = key.includes('SAMSUNG') ? samsungPrice : currency === 'USD' ? '161.256' : '224200'
      return { key, currency, value, status: 'single_market', reasons: [], asOf: new Date().toISOString() }
    }) } })
  })
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  const limit = ticket.getByRole('button', { name: '지정가', exact: true })
  const price = ticket.getByLabel(/^주문가격/)
  const currentQuote = page.locator('.terminal-current-quote')
  await expect(limit).toHaveAttribute('aria-pressed', 'true')
  await expect(currentQuote.getByRole('img', { name: '195,000', exact: true })).toBeVisible()
  await expect(price).toHaveValue('')
  await limit.click()
  await expect(price).toHaveValue('198765')
  await price.fill('198800')
  samsungPrice = '199120.67'
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(currentQuote.getByRole('img', { name: '195,000', exact: true })).toBeVisible()
  await expect(price).toHaveValue('198800')
  await expect(async () => {
    await limit.click()
    await expect(price).toHaveValue('199121', { timeout: 1000 })
  }).toPass({ timeout: 5000 })

  await page.locator('.terminal-instruments').getByRole('button', { name: /엔비디아/ }).click()
  await expect(currentQuote.getByRole('img', { name: '161.26', exact: true })).toBeVisible()
  await expect(price).toHaveValue('')
  await limit.click()
  await expect(price).toHaveValue('161.26')
  expect(f.submitted).toHaveLength(0)
})

test('KODEX 200 name fits beside a live quote and the chart caption is centered', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: {
    items: [{ ...product, id: 'kodex', code: 'KODEX200', marketId: 'binance-kodex200', assetId: 'kodex200', currency: 'KRW' }], nextCursor: null,
  } }))
  await page.route(`${api}/instruments/reference-prices?**`, route => route.fulfill({ json: { items: [{
    key: 'binance:KODEX200USDT|KRW', currency: 'KRW', status: 'single_market', reasons: [], value: '85450',
    asOf: new Date().toISOString(), changeBasis: { kind: 'regular_session_close_estimate' },
    change: { absolute: '1120', percent: '1.33' },
  }] } }))
  await page.goto('/practice')
  const row = page.locator('.terminal-instruments button').filter({ hasText: 'KODEX 200 ETF' })
  await expect(row.locator('[data-price-value]')).toHaveAttribute('data-price-value', '85450')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    const name = row.locator('.terminal-instrument-heading strong')
    expect(await name.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const heading = requiredFixture(await page.locator('.terminal-quote .detail-identity h2').boundingBox())
    const caption = requiredFixture(await page.locator('.terminal-quote .detail-pair').boundingBox())
    if (caption.x >= heading.x + heading.width) {
      expect(Math.abs(heading.y + heading.height / 2 - caption.y - caption.height / 2)).toBeLessThanOrEqual(1)
    }
  }
})

test('personal trading matches the market display but keeps the execution price for limit orders', async ({ page }) => {
  const f = await fixture(page)
  const closing = { baseline: '160000', absolute: '5000', percent: '3.13', source: 'provider' } as const
  await mockDomesticStocks(page, () => ({ SAMSUNG: { value: '165000', comparison: closing } }))
  await mockDomesticStockStream(page, () => ({ SAMSUNG: { value: '165000', comparison: closing } }))
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: {
    items: [{ ...product, currency: 'KRW' }], nextCursor: null,
  } }))
  await page.route(`${api}/instruments/reference-prices?**`, route => route.fulfill({ json: { items: [{
    key: 'binance:SAMSUNGUSDT|KRW', currency: 'KRW', status: 'single_market',
    reasons: [], asOf: new Date().toISOString(), value: '168000',
  }] } }))
  await page.goto('/')
  const home = page.getByRole('link', { name: '삼성전자 상세 정보' })
  await expect(home.locator('[data-price-value]')).toHaveAttribute('data-price-value', '165000')
  await expect(home.locator('.market-featured-change')).toContainText('+3.13%')
  await page.goto('/practice')
  for (const quote of ['.terminal-instrument-quote', '.terminal-current-quote']) {
    await expect(page.locator(quote).locator('[data-price-value]')).toHaveAttribute('data-price-value', '165000')
    await expect(page.locator(quote).locator('.market-featured-change')).toContainText('+3.13%')
  }
  const limit = page.getByRole('button', { name: '지정가', exact: true })
  await expect(async () => {
    await limit.click()
    await expect(page.locator('#personal-limit')).toHaveValue('168000', { timeout: 1000 })
  }).toPass({ timeout: 5000 })
  expect(f.submitted).toHaveLength(0)
})

test('ETFs and domestic contracts use asset display currencies and converted observed bars', async ({ page }) => {
  const f = await fixture(page)
  await mockDomesticStocks(page)
  const entries = [['SPY', 'SPY ETF'], ['QQQ', 'QQQ ETF'], ['KODEX200', 'KODEX 200 ETF'], ['SOXL', 'SOXL'], ['KORU', 'KORU'], ['SKHYNIX', 'SK하이닉스'], ['SAMSUNG', '삼성전자']]
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: entries.map(([symbol], i) => ({ ...product, id: `catalog-${i}`, code: `general-${symbol.toLowerCase()}`, marketId: `binance-${symbol.toLowerCase()}` })), nextCursor: null } }))
  const quoteRequests: string[] = [], candleRequests: URL[] = []
  await page.route(`${api}/instruments/**`, route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/stream')) return route.abort()
    if (url.pathname.endsWith('/reference-prices')) {
      const keys = url.searchParams.getAll('item'); quoteRequests.push(...keys)
      return route.fulfill({ json: { items: keys.map(key => ({ key, value: '123.45', currency: key.split('|')[1], status: 'single_market', reasons: [], asOf: new Date().toISOString(), changeBasis: { kind: 'regular_session_close_estimate' }, change: { absolute: '1.23', percent: key.includes('QQQ') ? '-1.01' : '1.01' } })) } })
    }
    candleRequests.push(url)
    return route.fulfill({ json: { status: 'available', reasons: [], nextBefore: null, barType: 'sampled_converted_reference', items: [0, 1, 2].map(i => ({ openTime: new Date(Math.floor(Date.now()/60000)*60000-(2-i)*60000).toISOString(), open: '120', high: '125', low: '119', close: '123.45', volume: '10' })) } })
  })
  await page.goto('/practice')
  await expect(page.locator('.terminal-instrument-heading strong')).toHaveText(['삼성전자', 'SK하이닉스', 'KORU', 'SOXL', 'SPY ETF', 'QQQ ETF', 'KODEX 200 ETF'])
  await expect(page.locator('.terminal-quote h2')).toHaveText('삼성전자')
  for (const [symbol, name] of entries) {
    const currency = ['KODEX200', 'SAMSUNG', 'SKHYNIX'].includes(symbol) ? 'KRW' : 'USD'
    const label = currency === 'KRW' ? '원' : '$'
    const row = page.getByRole('complementary', { name: '거래 종목' }).getByRole('button').filter({ has: page.locator('strong', { hasText: name }) })
    await expect(row.locator('[data-live-quote]')).toHaveAttribute('data-live-quote', `binance:${symbol}USDT`)
    await expect(row.locator('[data-price-value]')).toHaveAttribute('data-price-value', currency === 'KRW' ? '123' : '123.45')
    await expect(row.locator('.market-headline-value small')).toHaveText(label)
    const percent = symbol === 'QQQ' ? '-1.01%' : ['SAMSUNG', 'SKHYNIX'].includes(symbol) ? '+2.88%' : '+1.01%'
    await expect(row.locator('.market-featured-change')).toContainText(percent)
    await expect(row.locator('.market-featured-change')).toHaveClass(new RegExp(symbol === 'QQQ' ? 'market-down' : 'market-up'))
    await expect(row).not.toContainText('contract')
    await expect(row.locator('.market-headline-value')).toHaveCSS('font-size', '12px')
    await row.click()
    await expect(page.locator('.terminal-quote h2')).toHaveText(name)
    const sourceSymbol = symbol === 'SAMSUNG' ? 'SMSN' : symbol === 'SKHYNIX' ? 'SKHX' : symbol
    await expect(page.locator('.terminal-quote .detail-pair')).toHaveText(sourceSymbol)
    await expect(page.locator('.terminal-quote [data-price-value]')).toHaveAttribute('data-price-value', currency === 'KRW' ? '123' : '123.45')
    await expect(page.locator('.terminal-quote .market-featured-value small')).toHaveText(label)
    const priceBounds = requiredFixture(await page.locator('.terminal-quote .market-featured-value').boundingBox())
    const changeBounds = requiredFixture(await page.locator('.terminal-quote .market-featured-change').boundingBox())
    expect(changeBounds.x).toBeGreaterThanOrEqual(priceBounds.x + priceBounds.width)
    await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', '3')
    await expect.poll(() => quoteRequests.includes(`binance:${symbol}USDT|${currency}`)).toBe(true)
    expect(candleRequests.some(url => decodeURIComponent(url.pathname).endsWith(`/binance:${symbol}USDT/reference-bars`))).toBe(!['SAMSUNG', 'SKHYNIX'].includes(symbol))
  }
  await page.getByRole('combobox', { name: '봉 주기', exact: true }).selectOption('15m')
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-interval', '15m')
  expect(candleRequests.some(url => decodeURIComponent(url.pathname).endsWith('/binance:SAMSUNGUSDT/reference-bars'))).toBe(false)
  // Currency changes affect display only; order payload and native settlement units remain unchanged.
  await page.getByRole('button', { name: '지정가', exact: true }).click()
  await expect(page.getByLabel('주문가격 (USDT)')).toBeVisible()
  expect(quoteRequests.some(key => key.endsWith('|USDT'))).toBe(false)
  expect(f.submitted).toHaveLength(0)
})

test('personal trading uses the market price summary and links to detailed sources', async ({ page }) => {
  const f = await fixture(page)
  await page.goto('/')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  const guide = page.getByRole('dialog', { name: '추정가 안내' })
  const summary = await guide.locator('.price-guide-popover-content p').allTextContents()
  expect(summary).toHaveLength(2)
  await page.goto('/practice')
  await page.getByRole('button', { name: '가격 안내', exact: true }).click()
  await expect(guide.locator('.price-guide-popover-content p')).toHaveText(summary)
  await guide.getByRole('link', { name: '데이터 출처와 가격 안내' }).click()
  await expect(page.getByRole('region', { name: '삼성전자 가격 기준' })).toContainText('한국 표준시(KST)')
  await expect(page.getByRole('heading', { name: '차트와 모의체결' })).toBeVisible()
  expect(f.submitted).toHaveLength(0)
})

test('personal trading requests calendar bars with a window covering the year start', async ({ page }) => {
  const f = await fixture(page)
  // Samsung Electro-Mechanics uses reference bars. Samsung Electronics uses domestic daily history.
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: {
    items: [{ ...product, id: 'samsungem', code: 'SAMSUNGEM', assetId: 'samsungem', marketId: 'binance-samsungem', currency: 'KRW' }],
    nextCursor: null,
  } }))
  await page.goto('/practice')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  for (const [label, interval] of [['주', '1w'], ['월', '1M'], ['년', '1y']]) {
    const pending = page.waitForResponse(reply => {
      const url = new URL(reply.url())
      return url.pathname.endsWith('/reference-bars') && url.searchParams.get('interval') === interval
    })
    await chart.getByRole('button', { name: label, exact: true }).click()
    const query = new URL((await pending).url()).searchParams
    expect(query.get('currency')).toBe('KRW')
    const from = Date.parse(requiredFixture(query.get('from')))
    const to = Date.parse(requiredFixture(query.get('to')))
    expect(to - from).toBe(3650 * 86400000)
    await expect(chart).toHaveAttribute('data-interval', interval)
  }
  expect(f.submitted).toHaveLength(0)
})

test('unknown trading contracts remain unbound instead of requesting or inventing market data', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [{ ...product, marketId: 'binance-unknown', code: 'UNKNOWN' }], nextCursor: null } }))
  const paths: string[] = []
  page.on('request', request => { if (request.url().includes('/instruments/')) paths.push(request.url()) })
  await page.goto('/practice')
  await expect(page.getByText('등록된 거래 상품이 없습니다.')).toBeVisible()
  await expect(page.locator('.candle-chart')).toHaveCount(0)
  expect(paths.some(path => path.includes('UNKNOWN'))).toBe(false)
})

for (const onlyBitcoin of [false, true]) {
  test(`BTC and IWM lineup exclusion keeps ticker and safe selection (only BTC: ${onlyBitcoin})`, async ({ page }) => {
    const f = await fixture(page)
    const bitcoin = { ...product, id: 'btc-product', code: 'BTCUSDT', marketId: 'binance-btc', assetId: 'btc' }
    await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: onlyBitcoin ? [bitcoin, { ...bitcoin, id: 'iwm-product', assetId: 'iwm', marketId: 'binance-iwm', code: 'IWMUSDT' }] : [bitcoin, { ...bitcoin, id: 'iwm-product', assetId: 'iwm', marketId: 'binance-iwm', code: 'IWMUSDT' }, product], nextCursor: null } }))
    await page.goto('/practice')
    const list = page.locator('.terminal-instruments')
    await expect(list.locator('li')).toHaveCount(onlyBitcoin ? 0 : 1)
    await expect(list).not.toContainText('BTC')
    await expect(list).not.toContainText('IWM')
    if (onlyBitcoin) {
      await expect(page.getByText('등록된 거래 상품이 없습니다.')).toBeVisible()
      await expect(page.getByRole('form', { name: '개인 모의매매 주문' }).getByRole('button', { name: '매수 주문' })).toBeDisabled()
    } else {
      await expect(list.getByRole('button')).toHaveAttribute('aria-pressed', 'true')
      await expect(list.locator('.terminal-instrument-heading small')).toHaveText('SAMSUNG')
      await expect(list.locator('.terminal-instrument-heading small')).toHaveCSS('color', 'rgb(137, 148, 157)')
      await expect(page.locator('.terminal-quote h2')).toHaveText('삼성전자')
    }
    await expect(page.getByRole('tabpanel', { name: '보유 종목', exact: true })).toBeVisible()
    expect(f.submitted).toHaveLength(0)
  })
}

test('reference chart follows live price, preserves OHLC and canvas, and rejects delayed or out-of-order quotes', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: {
    items: [{ ...product, marketId: 'binance-kodex200', currency: 'KRW' }], nextCursor: null,
  } }))
  const now = Date.now(), minute = Math.floor(now / 60000) * 60000
  await page.clock.install({ time: now })
  // Live rows arrive on the tab websocket (the per-key SSE stream was removed on 2026-12-18).
  await page.route(url => url.pathname === '/api/v1/site-status', route => route.fulfill({ json: {
    value: null, status: 'unavailable', reasons: [], items: [], nextBefore: null, capabilities: { unifiedStream: 1, streamSocket: 1 },
  } }))
  const referenceKey = 'binance:KODEX200USDT|KRW'
  const sockets: { ws: WebSocketRoute; seq: number }[] = []
  await page.routeWebSocket(/\/api\/v1\/ws(?:\?|$)/, ws => {
    const socket = { ws, seq: 0 }
    ws.onClose((code, reason) => { sockets.splice(sockets.indexOf(socket), 1); void ws.close({ code, reason }) })
    ws.onMessage(message => {
      const request = JSON.parse(String(message)) as { type: string; id: string; items?: string[] }
      if (request.type !== 'subscribe' && request.type !== 'unsubscribe') return
      if (request.items?.includes(referenceKey) && !sockets.includes(socket)) sockets.push(socket)
      ws.send(JSON.stringify({ v: 1, type: 'ack', re: request.id }))
    })
    ws.send(JSON.stringify({ v: 1, type: 'hello', seq: ++socket.seq, data: { v: 1, id: 'reference-chart-socket-0000'.slice(0, 22), limits: { items: 64, views: 8 } } }))
  })
  let storedClose = '123', storedAt = minute + 1
  const requests: string[] = []
  await page.route(`${api}/instruments/**/reference-bars?**`, route => {
    requests.push(route.request().url())
    return route.fulfill({json:{status:'available',reasons:[],barType:'sampled_converted_reference',incremental:true,nextBefore:null,
      items:[-2,-1,0].map(i=>({openTime:new Date(minute+i*60000).toISOString(),open:'120',high:i===0?String(Math.max(125,Number(storedClose))):'125',low:'119',close:i===0?storedClose:'123',firstSampleAt:new Date(minute+i*60000).toISOString(),lastSampleAt:new Date(i===0?storedAt:minute+i*60000+1).toISOString()}))}})
  })
  const historyReady = page.waitForResponse(r => r.ok() && r.url().includes('/reference-bars?'))
  await page.goto('/practice')
  await historyReady
  const chart = page.locator('.candle-chart'), close = chart.locator('.candle-legend b').nth(3)
  await expect.poll(async () => {
    await page.clock.runFor(350)
    return (await chart.count()) ? chart.getAttribute('data-bars') : null
  }, { timeout: 15_000 }).toBe('3')
  await expect(close).toHaveText('123')
  const canvas = await chart.locator('canvas').first().elementHandle()
  const push = async (value: string | null, at: number, reasons: string[] = [], sentAt?: number) => {
    await expect.poll(() => sockets.length).toBeGreaterThan(0)
    const row = { key: referenceKey, value, currency: 'KRW', asOf: new Date(at).toISOString(), status: value === null ? 'unavailable' : 'single_market', reasons, change24h: null }
    for (const socket of sockets) socket.ws.send(JSON.stringify({ v: 1, type: 'quotes', seq: ++socket.seq, data: { v: 1,
      items: [{ key: referenceKey, row }], ...(sentAt !== undefined && { sentAt: new Date(sentAt).toISOString() }) } }))
  }
  await push('130', now - 100)
  await expect(close).toHaveText('130')
  await expect(chart.locator('.candle-legend b').nth(0)).toHaveText('120')
  await expect(chart.locator('.candle-legend b').nth(1)).toHaveText('130')
  await push('118', now)
  await expect(close).toHaveText('118')
  await expect(chart.locator('.candle-legend b').nth(2)).toHaveText('118')
  await push('129', now, [], now + 500)
  await expect(close).toHaveText('129')
  await push('91', now, [], now + 250)
  await expect(close).toHaveText('129')
  await push('90', now - 500)
  await expect(close).toHaveText('129')
  await push(null, now, ['STALE_INPUT'])
  await expect(close).toHaveText('129')
  expect(await requiredFixture(canvas).evaluate(element => element.isConnected)).toBe(true)
  await page.clock.fastForward(5100)
  await expect.poll(() => requests.some(url => new URL(url).searchParams.has('after'))).toBe(true)
  await expect(close).toHaveText('129')
  storedClose = '135'; storedAt = now + 6000
  await page.clock.fastForward(5100)
  await expect(close).toHaveText('135')
  expect(await requiredFixture(canvas).evaluate(element => element.isConnected)).toBe(true)
  await page.clock.setSystemTime(minute + 61000)
  await push('127', minute + 61000)
  await expect(chart).toHaveAttribute('data-bars','4')
  await expect(close).toHaveText('127')
  await expect(chart).toHaveAttribute('data-volume','false')
  expect(requests.every(url=>!url.includes('/candles'))).toBe(true)
  await push(null, minute + 61000, ['SOURCE_POLICY_UNRESOLVED'])
  await expect(chart).toHaveAttribute('data-bars','0')
})

test('desktop activity keeps holdings and unified order history on the left and Arena on the right', async ({ page }) => {
  const f = await fixture(page)
  f.orders.push({ id: 'waiting', productId: product.id, currency: 'USD', side: 'BUY', type: 'limit', status: 'open', quantity: '10', filledQuantity: '2', remainingQuantity: '8', cancelledQuantity: '0', limitPrice: '101.123456789012345678', createdAt: '2026-11-13T01:32:10Z' }, { id: 'done', productId: product.id, currency: 'KRW', side: 'BUY', type: 'market', status: 'filled', quantity: '1', filledQuantity: '1', remainingQuantity: '0', cancelledQuantity: '0', limitPrice: null, inputAmount: '200000', createdAt: '2026-11-12T07:12:00Z' })
  const marketQuantity = { ...receiptOrder, id: 'market-quantity', currency: 'KRW', type: 'market', status: 'partially_filled', quantity: '3', filledQuantity: '2', cancelledQuantity: '1', limitPrice: null }
  f.orders.push(marketQuantity, { ...marketQuantity, id: 'market-cancelled', status: 'cancelled', filledQuantity: '0', cancelledQuantity: '3' })
  let receiptReads = 0
  await page.route(`${api}/me/personal-account/orders/${marketQuantity.id}`, route => {
    receiptReads++
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { order: marketQuantity, tradeIds: [receiptId] } })
  })
  await page.route(`${api}/me/personal-account/trades/${receiptId}`, route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { ...detail, currency: 'KRW', quantity: '2', notional: '100000.125' } })
  })
  await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: {
    items: [
      { position: { marketId: product.marketId, instrumentId: 'binance:SAMSUNGUSDT', currency: 'KRW', unit: 'contract', quantity: '12.5', availableQuantity: '10.5', reservedQuantity: '2', averageEntryPrice: '98.42' }, value: { netProceeds: '1280.150000000000000001', unrealizedNet: '49.9', netReturnPercent: '4.056' }, reporting: { unrealizedNetKrw: '49.9', assetPnlKrw: '49.9', fxPnlKrw: '0' } },
      { position: { marketId: 'binance-nvda', instrumentId: 'binance:NVDAUSDT', currency: 'USD', unit: 'contract', quantity: '1', availableQuantity: '1', reservedQuantity: '0', averageEntryPrice: '200' }, value: { netProceeds: '187.52', unrealizedNet: '-12.48', netReturnPercent: '-6.24' }, reporting: null },
      { position: { marketId: 'unknown-market', instrumentId: 'UNKNOWN', currency: 'USDT', unit: 'contract', quantity: '1', availableQuantity: '1', reservedQuantity: '0', averageEntryPrice: '100' }, value: null, reporting: null },
    ],
    nextCursor: null,
  } }))
  await page.route(`${api}/instruments/reference-prices?**`, route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item')
    return route.fulfill({ json: { items: keys.map(key => ({ key, value: '103.12', currency: key.split('|')[1], status: 'single_market', reasons: [], asOf: new Date().toISOString() })) } })
  })
  await page.goto('/practice')
  const activity = page.getByRole('region', { name: '보유 및 거래 내역' })
  const holdings = activity.getByRole('tabpanel', { name: '보유 종목', exact: true })
  const holdingsTab = activity.getByRole('tab', { name: '보유 종목' })
  const ordersTab = activity.getByRole('tab', { name: '주문 내역' })
  const promo = activity.getByRole('link', { name: 'Arena 보기' })
  await expect(promo).toHaveAttribute('href', '/competitions')
  await expect(holdingsTab).toHaveAttribute('aria-selected', 'true')
  await expect(activity.getByRole('tab')).toHaveText(['보유 종목', '주문 내역'])
  await expect(activity.getByRole('tabpanel')).toHaveCount(1)
  await expect(holdings.getByTitle('98.42')).toHaveText('98원')
  await expect(holdings.getByRole('columnheader', { name: '현재가', exact: true })).toBeVisible()
  const holdingPrice = holdings.getByRole('row', { name: /삼성전자/ }).getByRole('cell').nth(2).locator('.activity-amount')
  await expect(holdingPrice).toBeVisible()
  await expect(holdingPrice).not.toHaveAttribute('title', /./)
  await expect(holdings.getByRole('columnheader', { name: '평가손익(수익률)', exact: true })).toBeVisible()
  await expect(holdings.getByRole('row', { name: /삼성전자/ }).getByRole('cell').last()).toHaveText('+59원(+4.78%)')
  const usdLoss = holdings.getByRole('row', { name: /엔비디아/ }).getByRole('cell').last().locator('.activity-amount').first()
  await expect(usdLoss).toHaveText('-$96.88')
  await expect(usdLoss).toHaveAttribute('data-direction', 'down')
  const table = holdings.getByRole('table')
  await expect(table.getByRole('button')).toHaveCount(2)
  await expect(table.getByRole('row', { name: /삼성전자/ }).getByRole('cell').nth(3)).toHaveText('1,289원')
  const nvidiaValue = table.getByRole('row', { name: /엔비디아/ }).getByRole('cell').nth(3)
  await expect(nvidiaValue).toHaveText('103원$103.12')
  await nvidiaValue.click()
  await expect(page.locator('.terminal-quote h2')).toHaveText('엔비디아')
  await expect(page.locator('.terminal-ticket .terminal-submit')).toBeDisabled()
  await expect(table.locator('tbody tr')).toHaveCount(3)
  await expect(holdings.getByLabel('전체 보유 평가')).toContainText('—')
  expect(receiptReads).toBe(0)
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 1000 })
    const tabsBox = requiredFixture((await activity.getByRole('tablist').boundingBox()))
    const promoBox = requiredFixture((await activity.locator('.activity-promo .arena-promo').boundingBox()))
    expect(promoBox.x - tabsBox.x - tabsBox.width).toBeCloseTo(24)
    expect(promoBox.y - tabsBox.y).toBeCloseTo(16)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await expect(holdings.getByRole('row').filter({ hasText: 'UNKNOWN' }).getByRole('cell').last()).toHaveText('—')
  await expect(activity.locator('.home-asset-icon').first()).toBeVisible()
  await holdingsTab.focus(); await page.keyboard.press('ArrowRight')
  await expect(ordersTab).toBeFocused()
  await expect(activity.getByRole('button', { name: '주문 취소', exact: true })).toHaveCount(1)
  await expect(activity.getByRole('tabpanel')).not.toContainText('SAMSUNG-UNIT')
  const entries = activity.getByRole('tabpanel', { name: '주문 내역' }).getByRole('listitem')
  // No '·' between order details.
  await expect(entries).toHaveCount(4)
  const details = await entries.allTextContents()
  expect(details.filter(text => text.includes('·'))).toEqual([])
  const waiting = entries.filter({ hasText: '주문가' })
  const marketAmount = entries.filter({ hasText: '금액 상한 200,000원' })
  const marketSell = entries.filter({ has: page.getByRole('button', { name: '삼성전자 매도 체결 상세' }) })
  await expect(waiting.getByTitle('101.123456789012345678')).toHaveText('$101.12')
  await expect(waiting.locator('.activity-order-direction')).toHaveText('$1,011.23 매수')
  await expect(marketAmount.locator('.activity-order-direction')).toHaveText('200,000원 매수')
  await expect(marketAmount).toContainText('시장가')
  await expect(marketAmount.getByText('주문가', { exact: true })).toHaveCount(0)
  await marketSell.scrollIntoViewIfNeeded()
  await expect(marketSell.locator('.activity-order-direction')).toHaveText('100,000원 매도')
  await expect(marketSell.getByTitle('100000.125')).toHaveText('100,000원')
  await expect(entries.filter({ hasText: '취소 3' }).locator('.activity-order-direction')).toHaveText('매도')
  expect(receiptReads).toBe(1)
  await expect(activity.getByText('10:32', { exact: true }).first()).toBeVisible()
  await expect(activity.getByText('10:32:10')).toHaveCount(0)
  await expect(activity.getByRole('button', { name: /체결 상세/ })).toHaveCount(3)
  await expect(holdings).toBeHidden()
  await expect(promo).toBeVisible()
  await ordersTab.focus(); await page.keyboard.press('ArrowRight')
  await expect(holdingsTab).toBeFocused()
  await expect(table.getByText('삼성전자', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(f.submitted).toHaveLength(0); expect(f.cancels()).toBe(0)
})

test('portfolio summary shows authenticated server totals and refreshes after an order and polling', async ({ page }) => {
  const f = await fixture(page)
  await page.clock.install()
  let requests = 0
  let summary: Record<string, unknown> = { ...unavailableSummary, status: 'available', positionCount: 52, netProceedsKrw: '1905028', remainingBasisKrw: '1816230', unrealizedNetKrw: '88798', netReturnPercent: '4.889139', reservedBuyAmountKrw: '0', availableBuyAmountKrw: '98094972' }
  await page.route(`${api}/me/personal-account/valuation-summary`, route => {
    expect(route.request().method()).toBe('GET')
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    requests++
    return route.fulfill({ json: summary })
  })
  await page.goto('/practice')
  const totals = page.getByLabel('전체 보유 평가')
  await expect(totals.locator('dt')).toHaveText(['총 평가금액', '평가손익'])
  const remainingBuy = page.getByRole('form', { name: '개인 모의매매 주문' }).locator('#personal-input-hint > div').filter({ hasText: '주문 가능 금액' })
  await expect(totals.getByTitle('1905028')).toHaveText('1,905,028원')
  await expect(remainingBuy).toHaveText('주문 가능 금액98,094,972원')
  await expect(totals.getByTitle('88798')).toHaveText('+88,798원')
  await expect(totals.getByTitle('4.889139')).toHaveText('+4.89%')
  await expect(page.getByRole('tab', { name: '보유 종목', exact: true })).toHaveText('보유 종목')
  const initialRequests = requests

  summary = { ...unavailableSummary, status: 'partial', netProceedsKrw: '1804550.01', reservedBuyAmountKrw: '500000', availableBuyAmountKrw: '97695449.99' }
  await page.getByLabel('주문가격 (USDT)', { exact: true }).fill('100')
  await page.getByRole('button', { name: '매수 주문', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect(totals.getByTitle('1804550.01')).toHaveText('1,804,550원')
  await expect(remainingBuy).toHaveText('주문 가능 금액97,695,449원')
  await expect(totals.getByTitle('4.889139')).toHaveCount(0)
  await expect(totals.locator('dd').nth(1)).toHaveText('—')
  expect(f.submitted).toHaveLength(1)
  expect(requests).toBeGreaterThan(initialRequests)

  summary = { ...summary, reservedBuyAmountKrw: '0', availableBuyAmountKrw: '98195449.99' }
  await page.getByRole('tab', { name: '주문 내역', exact: true }).click()
  await page.getByRole('button', { name: '주문 취소', exact: true }).click()
  await expect(remainingBuy).toHaveText('주문 가능 금액98,195,449원')
  expect(f.cancels()).toBe(1)
  await page.getByRole('tab', { name: '보유 종목', exact: true }).click()

  summary = { ...unavailableSummary, status: 'available', netProceedsKrw: '1700000', remainingBasisKrw: '1816230', unrealizedNetKrw: '-116230', netReturnPercent: '-6.3995', reservedBuyAmountKrw: '0', availableBuyAmountKrw: '98300000' }
  await page.clock.fastForward(16000)
  await expect(totals.getByTitle('-116230')).toHaveText('-116,230원')
  await expect(totals.getByTitle('-116230')).toHaveAttribute('data-direction', 'down')
  await expect(totals.getByTitle('-6.3995')).toHaveText('-6.40%')
  await expect(remainingBuy).toHaveText('주문 가능 금액98,300,000원')

  summary = { ...summary, netProceedsKrw: '100000001', availableBuyAmountKrw: '0' }
  await page.clock.fastForward(16000)
  await expect(remainingBuy).toHaveText('주문 가능 금액0원')

  summary = { ...unavailableSummary, status: 'partial', netProceedsKrw: '1700000', availableBuyAmountKrw: null }
  await page.clock.fastForward(16000)
  await expect(remainingBuy).toHaveText('주문 가능 금액—')

  summary = { ...unavailableSummary, status: 'empty', positionCount: 0, netProceedsKrw: '0', remainingBasisKrw: '0', unrealizedNetKrw: '0', reservedBuyAmountKrw: '60060000', availableBuyAmountKrw: '39940000' }
  await page.clock.fastForward(16000)
  await expect(totals.locator('dd')).toHaveText(['0원', '0원(—)'])
  await expect(remainingBuy).toHaveText('주문 가능 금액39,940,000원')
  await expect(page.getByRole('tab', { name: '보유 종목', exact: true })).toHaveText('보유 종목')
})

test('activity initial errors remain retryable and empty states are distinct from loading', async ({ page }) => {
  await fixture(page)
  let fail = true
  await page.route(`${api}/me/personal-account/valuation?**`, route => fail ? route.fulfill({ status: 503, json: { code: 'TEMPORARY' } }) : route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.goto('/practice')
  const activity = page.getByRole('region', { name: '보유 및 거래 내역' })
  await expect(activity.getByRole('alert')).toBeVisible()
  await expect(activity.getByText('보유 종목이 없습니다.', { exact: true })).toHaveCount(0)
  fail = false
  await activity.getByRole('button', { name: '다시 불러오기' }).click()
  await expect(activity.getByText('보유 종목이 없습니다.', { exact: true })).toBeVisible()
  await activity.getByRole('tab', { name: '주문 내역' }).click()
  await expect(activity.getByText('주문 내역이 없습니다.', { exact: true })).toBeVisible()
  await expect(activity.getByRole('tab', { name: '체결 내역' })).toHaveCount(0)
})

test('personal lineup supports only stocks and ETFs, excluding metals, energy and crypto', async ({ page }) => {
  await fixture(page)
  const instrument = (symbol: string) => ({ ...product, id: symbol, code: `${symbol.toUpperCase()}USDT`, marketId: `binance-${symbol}`, assetId: symbol })
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [instrument('eth'), instrument('xrp'), instrument('sol'), instrument('cl'), instrument('xau'), instrument('bz'), instrument('natgas'), instrument('spy'), product], nextCursor: null } }))
  await page.goto('/practice')
  const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
  const unit = ticket.locator('#personal-quantity + span')
  await expect(page.locator('.terminal-instruments .terminal-instrument-heading strong')).toHaveText(['삼성전자', 'SPY ETF'])
  await expect(unit).toHaveText('주')
  await page.locator('.terminal-instruments').getByRole('button', { name: /SPY ETF/ }).click()
  await expect(unit).toHaveText('주')
  await expect(ticket.getByRole('button', { name: '매수', exact: true })).toBeEnabled()
})

for (const symbol of ['BTC', 'CL', 'BZ', 'NATGAS']) {
  test(`unlisted ${symbol} holding uses the server sell-only contract`, async ({ page }) => {
    const market = symbol === 'BTC' || symbol === 'BZ'
    const f = await fixture(page, { lost: symbol === 'BTC' })
    const sale = { ...product, id: 'd0000000-0000-0000-0000-000000000001', assetId: symbol.toLowerCase(),
      marketId: `binance-${symbol.toLowerCase()}`, code: symbol, quantityStep: '0.25', marketMaxQuantity: '1', priceTick: '0.05' }
    const position = { marketId: sale.marketId, instrumentId: `binance:${symbol}USDT`, unit: sale.unit, currency: sale.currency,
      quantity: '2', reservedQuantity: '0.5', availableQuantity: '1.5', averageEntryPrice: '100' }
    await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: {
      items: [{ productId: sale.id, sellOnlyProduct: sale, position, value: null, reporting: null }], nextCursor: null,
    } }))
    await page.goto('/practice')
    const holdings = page.getByRole('tabpanel', { name: '보유 종목' })
    await holdings.getByRole('button', { name: /차트 보기/ }).click()
    const form = page.getByRole('form', { name: '개인 모의매매 주문' })
    await expect(form.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
    await form.getByRole('button', { name: market ? '시장가' : '지정가', exact: true }).click()
    const submit = form.getByRole('button', { name: '매도 주문' })
    if (!market) {
      await form.getByLabel(/주문가격/).fill('100.01')
      await expect(submit).toBeDisabled()
      await form.getByLabel(/주문가격/).fill('100.05')
    }
    const qty = form.getByLabel('수량', { exact: true })
    for (const amount of ['0', '0.1', market ? '1.25' : '1.75']) {
      await qty.fill(amount)
      await expect(submit).toBeDisabled()
    }
    await qty.fill('0.75')
    await submit.click()
    await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
    await expect.poll(() => f.submitted.length).toBe(1)
    expect(f.submitted[0]).toMatchObject({ productId: sale.id, side: 'sell', quantity: '0.75', type: market ? 'market' : 'limit', timeInForce: market ? 'IOC' : 'GTC' })
    if (symbol === 'BTC') {
      // The first try and both quiet resends are lost; the member's retry after a reload lands.
      await expect(form.getByRole('button', { name: '매도 주문 다시 보내기', exact: true })).toBeVisible({ timeout: 10_000 })
      expect(f.submitted).toHaveLength(3)
      await page.reload()
      await page.getByRole('button', { name: '매도 주문 다시 보내기', exact: true }).click()
      await expect.poll(() => f.submitted.length).toBe(4)
      expect(new Set(f.submitted.map(body => JSON.stringify(body))).size).toBe(1)
      expect(f.orders).toHaveLength(1)
    }
  })
}

test('unlisted holding without rules or available quantity cannot submit a sale', async ({ page }) => {
  const f = await fixture(page)
  const sale = { ...product, id: 'held-btc', code: 'BTC', marketId: 'binance-btc', assetId: 'btc' }
  for (const state of ['legacy', 'reserved', 'closed', 'absent']) {
    await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: {
      items: state === 'absent' ? [] : [{ productId: sale.id, ...(state === 'legacy' ? {} : { sellOnlyProduct: sale }),
        position: { marketId: sale.marketId, instrumentId: 'binance:BTCUSDT', currency: sale.currency, unit: sale.unit,
          quantity: state === 'closed' ? '0' : '2', availableQuantity: state === 'legacy' ? '2' : '0', reservedQuantity: state === 'reserved' ? '2' : '0', averageEntryPrice: '100' },
        value: null, reporting: null }], nextCursor: null,
    } }))
    await page.goto('/practice')
    const trigger = page.getByRole('tabpanel', { name: '보유 종목' }).getByRole('button', { name: /차트 보기/ })
    if (state === 'absent') {
      await expect(page.getByText('보유 종목이 없습니다.', { exact: true })).toBeVisible()
      await expect(trigger).toHaveCount(0)
    } else {
      await trigger.click()
      const form = page.locator('.terminal-ticket')
      if (state === 'reserved') await form.getByRole('button', { name: '시장가', exact: true }).click()
      await expect(form.locator('.terminal-submit')).toBeDisabled()
    }
  }
  expect(f.submitted).toHaveLength(0)
})

test('held energy remains sell only with order cancellation and holdings intact', async ({ page }) => {
  const f = await fixture(page)
  const energy = { ...product, id: 'held-cl', code: 'CLUSDT', marketId: 'binance-cl', assetId: 'cl' }
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [energy, product], nextCursor: null } }))
  await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: { items: [{ position: { marketId: energy.marketId, instrumentId: 'binance:CLUSDT', currency: 'USDT', unit: 'contract', quantity: '2', availableQuantity: '1.5', reservedQuantity: '0.5', averageEntryPrice: '100' }, value: null, reporting: null }], nextCursor: null } }))
  await page.goto('/practice')
  await expect(page.locator('.terminal-instruments')).not.toContainText('WTI')
  await page.getByRole('tabpanel', { name: '보유 종목' }).getByRole('button', { name: /차트 보기/ }).click()
  const form = page.getByRole('form', { name: '개인 모의매매 주문' })
  await expect(form.getByRole('button', { name: '매수', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '매도', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await form.getByRole('button', { name: '지정가', exact: true }).click()
  await form.getByLabel(/주문가격/).fill('100')
  await form.getByRole('button', { name: '매도 주문' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
  await expect.poll(() => f.submitted.length).toBe(1)
  expect(f.submitted[0]).toMatchObject({ productId: 'held-cl', side: 'sell', quantity: '1' })
  await page.getByRole('tab', { name: '주문 내역', exact: true }).click()
  await page.getByRole('button', { name: /주문 취소/ }).click()
  await expect.poll(f.cancels).toBe(1)
  await page.getByRole('tab', { name: '보유 종목', exact: true }).click()
  await expect(page.getByRole('tabpanel', { name: '보유 종목', exact: true })).toContainText('WTI 원유')
})


test('personal chart draws and refreshes the average entry line only for a matching open holding', async ({ page }) => {
  await fixture(page)
  await mockDomesticStockStream(page, () => ({ SAMSUNG: { value: '105' } }), now => ({
    'hyperliquid:xyz:SMSN': [[Math.floor(now / 60000) * 60, 104, 110, 96, 105]],
  }))
  await page.clock.install()
  await page.addInitScript(() => {
    const stroke = CanvasRenderingContext2D.prototype.stroke
    CanvasRenderingContext2D.prototype.stroke = function () {
      if (this.strokeStyle === '#727985' && this.getLineDash().length) this.canvas.dataset.averageEntryStroke = 'true'
      Reflect.apply(stroke, this, arguments)
    }
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x) {
      if (text === '내 평균') {
        this.canvas.dataset.averageEntryLabel = x * this.getTransform().a > this.canvas.width * 0.75 ? 'right' : 'left'
      } else if (this.fillStyle === '#505963') {
        this.canvas.dataset.averageEntryAxisPrice = text.trim()
      }
      Reflect.apply(fillText, this, arguments)
    }
  })
  const samsung = { ...product, currency: 'KRW' }
  const nvidia = { ...product, id: 'nvidia', marketId: 'binance-nvda', assetId: 'NVDA', currency: 'USD' }
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [samsung, nvidia], nextCursor: null } }))
  let quantity = '2', averageEntryPrice = '100', nvidiaPositionCurrency = 'USDT'
  await page.route(`${api}/me/personal-account/valuation?**`, route => route.fulfill({ json: { items: [
    { position: { ...samsung, instrumentId: 'binance:SAMSUNGUSDT', quantity, availableQuantity: '0', reservedQuantity: quantity, averageEntryPrice } },
    { position: { ...nvidia, instrumentId: 'binance:NVDAUSDT', currency: nvidiaPositionCurrency, quantity: '2', availableQuantity: '2', reservedQuantity: '0', averageEntryPrice: '101' } },
  ], nextCursor: null } }))
  await page.route(`${api}/instruments/*/reference-bars?**`, route => route.fulfill({ json: {
    items: [{ openTime: new Date(Math.floor(Date.now() / 60000) * 60000).toISOString(), open: '104', high: '110', low: '96', close: '105' }],
    barType: 'sampled_converted_reference', status: 'available', reasons: [], nextBefore: null,
  } }))

  await page.goto('/practice')
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const averageEntry = chart.getByText(/^내 평균 /)
  await expect(averageEntry).toHaveText('내 평균 100원')
  await expect(chart.locator('canvas[data-average-entry-stroke="true"]')).toBeVisible()
  await expect(chart.locator('canvas[data-average-entry-label="right"]').first()).toBeVisible()
  await expect(chart.locator('canvas[data-average-entry-axis-price="100"]').first()).toBeVisible()
  const instruments = page.getByRole('complementary', { name: '거래 종목' })
  await instruments.getByRole('button', { name: /엔비디아/ }).click()
  await expect(chart).toHaveAttribute('data-bars', '1')
  await expect(averageEntry).toHaveCount(0)
  nvidiaPositionCurrency = 'USD'
  await page.clock.fastForward(16000)
  await expect(averageEntry).toHaveText('내 평균 $101.00')
  await expect(chart.locator('canvas[data-average-entry-axis-price="101.00"]').first()).toBeVisible()
  await instruments.getByRole('button', { name: /삼성전자/ }).click()
  await expect(averageEntry).toHaveText('내 평균 100원')

  averageEntryPrice = '102'
  await page.clock.fastForward(16000)
  await expect(averageEntry).toHaveText('내 평균 102원')
  await expect(chart.locator('canvas[data-average-entry-axis-price="102"]').first()).toBeVisible()
  quantity = '0'
  await page.clock.fastForward(16000)
  await expect(averageEntry).toHaveCount(0)
})

for (const currency of ['KRW', 'USD']) {
  test(`fiat order contract uses ${currency} labels and preserves exact price and amount`, async ({ page }) => {
    const f = await fixture(page)
    const symbol = currency === 'KRW' ? 'SAMSUNG' : 'NVDA'
    await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [{ ...product, marketId: `binance-${symbol.toLowerCase()}`, assetId: symbol, currency, priceTick: '0.01', minNotional: '5' }], nextCursor: null } }))
    await page.goto('/practice')
    const ticket = page.getByRole('form', { name: '개인 모의매매 주문' })
    await expect(ticket).not.toContainText('USDT')
    await expect(page.locator('.terminal-instrument-heading small')).toHaveText(symbol)
    await expect(page.locator('.terminal-quote .detail-identity')).not.toContainText('USDT')
    await ticket.getByRole('button', { name: '지정가', exact: true }).click()
    await ticket.getByLabel(`주문가격 (${currency === 'KRW' ? '원' : '$'})`, { exact: true }).fill('123.45')
    await ticket.getByLabel('수량', { exact: true }).fill('1')
    await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
    await expect(page.getByRole('dialog')).not.toContainText('USDT')
    await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
    await expect.poll(() => f.submitted.length).toBe(1)
    expect(f.submitted[0]).toMatchObject({ type: 'limit', limitPrice: '123.45', quantity: '1' })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.reload()
    await ticket.getByRole('button', { name: '시장가', exact: true }).click()
    await ticket.getByRole('button', { name: '금액으로', exact: true }).click()
    await ticket.getByLabel(`매수 금액 (수수료 포함 · ${currency === 'KRW' ? '원' : '$'})`, { exact: true }).fill('200.030000000000000001')
    await ticket.getByRole('button', { name: '매수 주문', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '주문', exact: true }).click()
    await expect.poll(() => f.submitted.length).toBe(2)
    expect(f.submitted[1]).toMatchObject({ type: 'market', amount: '200.030000000000000001' })
  })
}


test('USD trading header shows KRW equivalent beside price with one converted subscription', async ({ page }) => {
  await fixture(page)
  await page.route(`${api}/me/personal-account/products?**`, route => route.fulfill({ json: { items: [{ ...product, marketId: 'binance-nvda', assetId: 'NVDA', currency: 'USD' }], nextCursor: null } }))
  const sets: string[][] = []
  await page.route(`${api}/instruments/reference-prices?**`, route => {
    const keys = new URL(route.request().url()).searchParams.getAll('item'); sets.push(keys)
    return route.fulfill({ json: { items: keys.map(key => ({ key, value: key.endsWith('|KRW') ? '173456.78' : '123.45', currency: key.split('|')[1], status: 'single_market', reasons: [], asOf: new Date().toISOString() })) } })
  })
  await page.goto('/practice')
  const header = page.locator('.terminal-current-quote')
  await expect(header.getByTestId('krw-equivalent')).toHaveText('173,457원')
  await expect(header.locator('.market-featured-quote')).not.toHaveAttribute('title', /./)
  await expect(header.getByTestId('krw-equivalent')).not.toHaveAttribute('title', /./)
  await expect(page.locator('.terminal-instrument-quote [data-live-quote]')).not.toHaveAttribute('title', /./)
  expect(sets.some(keys => keys.includes('binance:NVDAUSDT|USD') && keys.includes('binance:NVDAUSDT|KRW'))).toBe(true)
  const positions = await header.evaluate(el => {
    const primary = el.querySelector('.market-featured-value')?.getBoundingClientRect()
    const krw = el.querySelector('[data-testid="krw-equivalent"]')?.getBoundingClientRect()
    if (!primary || !krw) throw new Error('Missing quote bounds')
    return { primaryRight: primary.right, krwLeft: krw.left, primaryBottom: primary.bottom, krwBottom: krw.bottom }
  })
  expect(positions.krwLeft).toBeGreaterThanOrEqual(positions.primaryRight)
  expect(Math.abs(positions.primaryBottom - positions.krwBottom)).toBeLessThan(10)
})

