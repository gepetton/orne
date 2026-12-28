import { orderPriceMessages } from "../account/order-price-filters"
import type { HaltEvidence } from "../trading/halt"
import type { OrderPriceFilters } from "../account/order-price-filters"
import { memberApi, MemberApiError, memberError } from '../account/api'
import { marketPageAssets } from '../detail-assets'
import { marketBinding } from '../market/api'
import { optionalEquities } from '../market/optional-equities'
import { socketOrderCommand } from './private-socket'
import type { Reserved, ReservedRequest } from '../trading/reserved-order'
export const personalPath = '/me/personal-account'
export type Page<T> = { items: T[]; nextCursor: string | number | null }
export type Product = OrderPriceFilters & { id: string; code: string; marketId: string; assetId: string; currency: string; unit: string; quantityStep: string; maxQuantity: string; feeRate: string }
export type Position = { marketId: string; instrumentId: string; currency: string; unit: string; quantity: string; availableQuantity: string; reservedQuantity: string; averageEntryPrice: string | null; cost?: string | null; unallocatedBuyFee?: string | null }
export type Valuation = { position: Position; productId?: string | null; sellOnlyProduct?: Product | null; evidence?: (HaltEvidence & { observedSaleQuantity?: string | null }) | null; status: string; reason: string | null; value: { netProceeds: string; unrealizedNet: string; netReturnPercent?: string | null } | null; reporting: { rate?: string | null; history?: { remainingBasisKrw: string | null } | null; status: string; netProceedsKrw: string | null; unrealizedNetKrw: string | null; assetPnlKrw: string | null; fxPnlKrw: string | null } | null }
export type ValuationSummary = {
  evaluatedAt: string; currency: 'KRW'; positionCount: number; status: 'available' | 'partial' | 'unavailable' | 'empty'
  netProceedsKrw: string | null; remainingBasisKrw: string | null; unrealizedNetKrw: string | null; netReturnPercent: string | null
  availableBuyAmountKrw?: string | null
  /** Present when the total includes halted instruments: the oldest pre-halt price time. */
  haltedQuoteAt?: string | null
}
export type Order = { id: string; sequence: number; clientKey: string; productId: string; currency?: string; side: string; type: string; status: string; reason: string | null; quantity: string; inputAmount?: string | null; filledQuantity: string; remainingQuantity: string; cancelledQuantity: string; limitPrice: string | null; createdAt: string; reserved?: Reserved | null }
export type Trade = { id: string; instrumentId: string; marketId: string; side: string; quantity: string; notional: string; fee: string; currency: string; executedAt: string }
export type TradeDetail = Trade & {
  unit: string; allocatedCost: string; allocatedBuyFee: string; realizedGross: string; realizedNet: string
  remainingQuantity: string; remainingCost: string; remainingBuyFee: string
  fills: { price: string; quantity: string; notional: string }[]
}
export type TradeReporting = {
  tradeId: string; status: string; reason: string | null; method: string | null; rate: string | null
  marketId: string | null; sourceAt: string | null; receivedAt: string | null
  remainingBasisKrw: string | null; realizedNetKrw: string | null
  realizedAssetPnlKrw: string | null; realizedFxPnlKrw: string | null
}
export type OrderRequest = { clientKey: string; productId: string; side: 'buy' | 'sell'; type: 'market' | 'limit'; timeInForce: 'IOC' | 'GTC'; mode: 'simulation'; quantity: string; limitPrice?: string } & ReservedRequest
export type Receipt = { order: Order; tradeIds: string[] }
function tradingAsset(instrumentId: string) {
  const binding = marketBinding(instrumentId)
  if (!binding) return undefined
  // The old contract keeps its own identifier and symbol in trade records.
  const asset = [...marketPageAssets, ...optionalEquities].find(asset => instrumentId === 'binance:ANTHROPICUSDT'
    ? asset.id === 'anthropic-pre-ipo' : marketBinding(asset.id)?.instrumentId === instrumentId)
  // Keep the retired IWM product readable in trading history.
  const retiredIwm = instrumentId === 'binance:IWMUSDT'
  const name = asset?.name ?? (retiredIwm ? { ko: 'IWM ETF', en: 'IWM ETF' } : undefined)
  const usesShareQuantity = asset?.id === 'openai-pre-ipo' || retiredIwm || asset?.category === 'koreanStocks' || asset?.category === 'usStocks'
  return name ? { id: instrumentId, name, symbol: binding.symbol, icon: asset?.icon ?? 'market-index', usesShareQuantity } : undefined
}
// Arena uses the execution venue's marketId in products, icons and valuation legs.
const domesticDisplayIds = new Map([
  ['hl-smsn', 'binance:SAMSUNGUSDT'],
  ['hl-skhx', 'binance:SKHYNIXUSDT'],
  ['hl-hyundai', 'binance:HYUNDAIUSDT'],
])
export function personalAsset({ marketId }: Pick<Product, 'marketId'>) {
  const displayId = domesticDisplayIds.get(marketId) ?? (marketId.startsWith('binance-')
    ? `binance:${marketId.slice('binance-'.length).toUpperCase()}USDT` : undefined)
  return displayId ? tradingAsset(displayId) : undefined
}
export function personalQuantityUnit(product: { marketId: string; unit?: string }) {
  if (personalAsset(product)?.usesShareQuantity) return '주'
  return product.unit === 'quoted_contract_unit' || product.unit === 'contract' ? '계약' : product.unit ?? ''
}
type TradingIdentity = { assetId: string; marketId: string; instrumentId?: string }
// Energy contracts leave the entry lineup; existing holdings retain sell access.
export const isEnergyTradingProduct = (product: TradingIdentity) =>
  ['cl', 'bz', 'natgas'].includes(product.assetId.toLowerCase())
  || ['binance-cl', 'binance-bz', 'binance-natgas'].includes(product.marketId)
  || ['binance:CLUSDT', 'binance:BZUSDT', 'binance:NATGASUSDT'].includes(product.instrumentId ?? '')
const isTradingProductVisible = (product: TradingIdentity) =>
  !['btc', 'iwm'].includes(product.assetId.toLowerCase())
  && !['binance-btc', 'binance-iwm'].includes(product.marketId)
  && !['binance:BTCUSDT', 'binance:IWMUSDT'].includes(product.instrumentId ?? '')
  && !isEnergyTradingProduct(product)
export const isPersonalTradingProduct = (product: TradingIdentity) =>
  isTradingProductVisible(product) && personalAsset(product)?.usesShareQuantity === true
const tradingPriority: Record<string, number> = { 'binance-samsung': 0, 'hl-smsn': 0, 'binance-skhynix': 1, 'hl-skhx': 1, 'binance-koru': 2, 'binance-soxl': 3, 'binance-xau': 5 }
export const sortTradingProducts = <T extends { marketId: string }>(products: readonly T[]): T[] =>
  [...products].sort((a, b) => (tradingPriority[a.marketId] ?? 4) - (tradingPriority[b.marketId] ?? 4))
export const tradingSymbol = (product: { marketId: string; instrumentId?: string }) => {
  const symbol = (product.instrumentId ? marketBinding(product.instrumentId)?.symbol : undefined) ?? personalAsset(product)?.symbol
  return symbol?.split('/')[0]
}
export const instrumentName = (id: string) => tradingAsset(id)?.name.ko ?? id
export const orderStatus = (order: Order) => ({ watching: '감시 중', open: '대기 중', filled: '전량 체결', partially_filled: Number(order.remainingQuantity) > 0 ? '부분 체결 · 대기 중' : '부분 체결 · 잔량 취소', cancelled: '취소' }[order.status] ?? order.status)
export function personalError(error: unknown, reservedOpen = false) {
  if (error instanceof MemberApiError) {
    if (['EXECUTION_FX_STALE', 'EXECUTION_FX_MISSING', 'EXECUTION_FX_INPUT_TIME_SKEW', 'PERSONAL_FX_STALE', 'PERSONAL_FX_MISSING', 'PERSONAL_FX_INPUT_TIME_SKEW'].includes(error.code)) {
      return '환율 갱신을 기다리고 있어요. 잠시 후 다시 주문해 주세요.'
    }
    const messages: Record<string, string> = { ...orderPriceMessages(reservedOpen), ORDERS_PAUSED: '지금은 신규 주문을 잠시 받지 않아요. 조회와 미체결 주문 취소는 그대로 할 수 있어요.', EXECUTION_FX_PUBLICATION_UNAVAILABLE: '지금은 환율을 확인할 수 없어 주문할 수 없어요.', PERSONAL_FX_PUBLICATION_UNAVAILABLE: '지금은 환율을 확인할 수 없어 살 수 없어요.', PERSONAL_PRODUCT_DISABLED: '거래가 중지된 상품이에요.', PERSONAL_BUY_SCOPE_EXCLUDED: '신규 매수는 상장 주식·ETF·OpenAI 추종 상품만 가능해요. 보유 수량은 매도할 수 있어요.', INSUFFICIENT_PERSONAL_AVAILABLE_QUANTITY: '매도 가능한 수량이 부족해요. 미체결 주문의 예약 수량을 확인해 주세요.', INVALID_PERSONAL_QUANTITY: '상품의 최소 단위와 최대 수량을 확인해 주세요.', PERSONAL_ORDER_KEY_CONFLICT: '기존 주문과 요청 내용이 달라요. 주문 내역을 확인해 주세요.' }
    return messages[error.code] ?? `${memberError(error)} (${error.code})`
  }
  return '응답을 확인하지 못했어요. 같은 주문으로 다시 확인해 주세요.'
}
const pendingKey = (member: string) => `orne:personal:pending:${member}`
export function readPending(member: string): OrderRequest | null {
  const raw = sessionStorage.getItem(pendingKey(member))
  if (!raw) return null
  const parsed = JSON.parse(raw) as OrderRequest
  // An order by amount from before they ended is not sent again: like an unreadable one it goes once the history is reread.
  if (!parsed.clientKey || !parsed.productId || parsed.mode !== 'simulation' || typeof parsed.quantity !== 'string' || 'amount' in parsed) throw new Error('INVALID_PENDING_ORDER')
  return parsed
}
export function savePending(member: string, order: OrderRequest) { sessionStorage.setItem(pendingKey(member), JSON.stringify(order)) }
export function clearPending(member: string) { sessionStorage.removeItem(pendingKey(member)) }
/** Websocket when the member channel is live (same server path), REST otherwise. */
export async function submitPersonal(order: OrderRequest) {
  const sent = await socketOrderCommand<Receipt>('order.place', { order })
  return sent ? sent.data : memberApi<Receipt>(`${personalPath}/orders`, { method: 'POST', body: order })
}
export async function cancelPersonal(orderId: string) {
  const sent = await socketOrderCommand<Receipt>('order.cancel', { orderId })
  return sent ? sent.data : memberApi<Receipt>(`${personalPath}/orders/${orderId}/cancel`, { method: 'POST', body: {} })
}
