// Personal practice API and quotes for the order notice tests (from the 12/24 screen review repro).
import { expect, type Page } from '@playwright/test'
import { answerQuotesFromRest, mockDomesticStocks, mockDomesticStockStream } from './domestic-stock-fixture'
export const api = 'https://api.orne.test/api/v1'
const member = { id: 'a0000000-0000-0000-0000-000000000001', createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T00:00:00Z' }
export const product = { id: 'b0000000-0000-0000-0000-000000000001', code: 'SAMSUNG-UNIT', marketId: 'binance-samsung', assetId: 'SAMSUNG', currency: 'USDT', unit: 'contract', quantityStep: '0.01', maxQuantity: '100', feeRate: '0.00015' }
/** A market IOC answer: all filled, half filled and half cancelled, or nothing filled. */
function marketResult(fill: 'full' | 'partial' | 'none' | null, quantity: string) {
  if (fill === 'full') return { status: 'filled', filledQuantity: quantity, remainingQuantity: '0', cancelledQuantity: '0' }
  if (fill === 'partial') return { status: 'partially_filled', filledQuantity: '0.5', remainingQuantity: '0', cancelledQuantity: '0.5' }
  if (fill === 'none') return { status: 'cancelled', filledQuantity: '0', remainingQuantity: '0', cancelledQuantity: quantity }
  return { status: 'open', filledQuantity: '0', remainingQuantity: quantity, cancelledQuantity: '0' }
}
const unavailableSummary = { evaluatedAt: '2026-11-19T00:00:00Z', currency: 'KRW', positionCount: 1, status: 'unavailable', netProceedsKrw: null, remainingBasisKrw: null, unrealizedNetKrw: null, netReturnPercent: null }
export async function fixture(page: Page, options: { missing?: boolean; empty?: boolean; lost?: boolean; openLost?: boolean; filters?: boolean; quantities?: boolean; fill?: 'full' | 'partial' | 'none' } = {}) {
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
    // A server from before share splits has no such read.
    if(path.endsWith('/split-adjustments'))return route.fulfill({status:404,json:{code:'RESOURCE_NOT_FOUND'}})
    if(path.endsWith('/cancel')){cancels++;expect(req.postDataJSON()).toEqual({});orders[0]={...orders[0],status:'cancelled',cancelledQuantity:orders[0].remainingQuantity,remainingQuantity:'0'};return route.fulfill({json:{order:orders[0],tradeIds:[]}})}
    if(path.endsWith('/orders')) {
      if(req.method()==='GET')return route.fulfill({json:{items:[...orders].reverse(),nextCursor:null}})
      const body=req.postDataJSON();submitted.push(body)
      let order=orders.find(o=>o.clientKey===body.clientKey)
      if(!order){order={...body,quantity:body.quantity??'2',inputAmount:body.amount??null,id:'c0000000-0000-0000-0000-000000000001',side:body.side.toUpperCase(),...marketResult(body.type==='market'?options.fill??'partial':null,body.quantity??'2'),createdAt:new Date().toISOString(),reason:null};orders.push(order)}
      if(lost>0){lost--;return route.abort('failed')}
      return route.fulfill({json:{order,tradeIds:[]}})
    }
    if(req.method()==='GET' && path.startsWith('/me/personal-account/orders/')) {
      const order = orders.find(item => item.id === path.split('/').at(-1))
      return route.fulfill(order ? { json: { order, tradeIds: [] } } : { status: 404, json: { code: 'RESOURCE_NOT_FOUND' } })
    }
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
