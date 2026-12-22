import { orderPriceErrors } from "../account/order-price-filters"
import type { OrderPriceFilters } from "../account/order-price-filters"
import { memberApi, MemberApiError, memberError } from '../account/api'
import { marketPageAssets } from '../detail-assets'
import { marketBinding } from '../market/api'
import { socketOrderCommand } from './private-socket'
export const personalPath = '/me/personal-account'
export type Page<T> = { items: T[]; nextCursor: string | number | null }
export type Product = OrderPriceFilters & { id: string; code: string; marketId: string; assetId: string; currency: string; unit: string; quantityStep: string; maxQuantity: string; feeRate: string }
export type Position = { marketId: string; instrumentId: string; currency: string; unit: string; quantity: string; availableQuantity: string; reservedQuantity: string; averageEntryPrice: string | null }
export type Valuation = { position: Position; productId?: string | null; sellOnlyProduct?: Product | null; status: string; reason: string | null; value: { netProceeds: string; unrealizedNet: string; netReturnPercent?: string | null } | null; reporting: { status: string; netProceedsKrw: string | null; unrealizedNetKrw: string | null; assetPnlKrw: string | null; fxPnlKrw: string | null } | null }
export type ValuationSummary = {
  evaluatedAt: string; currency: 'KRW'; positionCount: number; status: 'available' | 'partial' | 'unavailable' | 'empty'
  netProceedsKrw: string | null; remainingBasisKrw: string | null; unrealizedNetKrw: string | null; netReturnPercent: string | null
  availableBuyAmountKrw?: string | null
}
export type Order = { id: string; sequence: number; clientKey: string; productId: string; currency?: string; side: string; type: string; status: string; reason: string | null; quantity: string; inputAmount?: string | null; filledQuantity: string; remainingQuantity: string; cancelledQuantity: string; limitPrice: string | null; createdAt: string }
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
/** Stop-loss / take-profit prices in the product currency; only a BUY may carry them. */
export type ExitPrices = { stopLoss?: string; takeProfit?: string }
export type OrderRequest = { clientKey: string; productId: string; side: 'buy' | 'sell'; type: 'market' | 'limit'; timeInForce: 'IOC' | 'GTC'; mode: 'simulation'; limitPrice?: string } & ExitPrices & ({ quantity: string; amount?: never } | { amount: string; quantity?: never })
/** Server-side stop-loss / take-profit on the filled part of one BUY order. */
export type ExitOrder = {
  id: string; sequence: number; clientKey: string; orderId: string; marketId: string; currency: string
  stopLoss: string | null; takeProfit: string | null; coveredQuantity: string
  status: 'armed' | 'triggered' | 'completed' | 'cancelled' | 'rejected'
  triggerKind: 'stop_loss' | 'take_profit' | null; triggerBid: string | null; triggeredAt: string | null
  sellOrderId: string | null; submittedQuantity: string | null; filledQuantity: string | null
  reason: string | null; lastError: string | null; createdAt: string; updatedAt: string
  /** Totals across the sales of a latched condition; older servers leave them out. */
  soldQuantity?: string | null; pendingQuantity?: string | null; attempts?: number | null; lastAttemptAt?: string | null
}
export type Receipt = { order: Order; tradeIds: string[]; exitOrder?: ExitOrder | null }
export const exitActive = (exit: ExitOrder) => exit.status === 'armed' || exit.status === 'triggered'
export function exitStatus(exit: ExitOrder) {
  if (exit.status === 'armed') return Number(exit.coveredQuantity) > 0 ? '감시 중' : '체결 대기'
  if (exit.status === 'triggered') return exit.triggerKind === 'stop_loss' ? '손절 발동 · 매도 대기' : '익절 발동 · 매도 대기'
  if (exit.status === 'completed') return exit.triggerKind === 'stop_loss' ? '손절 매도 완료' : '익절 매도 완료'
  if (exit.status === 'rejected') return '매도 실패'
  return ({ USER_CANCELLED: '해제', SOURCE_NOT_FILLED: '매수 미체결로 종료', HOLDING_CLOSED: '보유 종료로 해제', NO_AVAILABLE_HOLDING: '매도 가능 수량 없음' } as Record<string, string>)[exit.reason ?? ''] ?? '종료'
}
const exitPath = `${personalPath}/exit-orders`
export const activeExits = () => memberApi<Page<ExitOrder>>(`${exitPath}?active=true&limit=100`)
export const attachExit = (orderId: string, prices: ExitPrices, clientKey: string = crypto.randomUUID()) =>
  memberApi<ExitOrder>(exitPath, { method: 'POST', body: { clientKey, orderId, mode: 'simulation', ...prices } })
export const amendExit = (id: string, prices: ExitPrices) =>
  memberApi<ExitOrder>(`${exitPath}/${encodeURIComponent(id)}/amend`, { method: 'POST', body: prices })
export const cancelExit = (id: string) =>
  memberApi<ExitOrder>(`${exitPath}/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} })
function tradingAsset(instrumentId: string) {
  const binding = marketBinding(instrumentId)
  if (!binding) return undefined
  // The old contract keeps its own identifier and symbol in trade records.
  const asset = marketPageAssets.find(asset => instrumentId === 'binance:ANTHROPICUSDT'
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
export const isTradingProductVisible = (product: TradingIdentity) =>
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
export const orderStatus = (order: Order) => ({ open: '대기 중', filled: '전량 체결', partially_filled: Number(order.remainingQuantity) > 0 ? '부분 체결 · 대기 중' : '부분 체결 · 잔량 취소', cancelled: '취소' }[order.status] ?? order.status)
export function personalError(error: unknown) {
  if (error instanceof MemberApiError) {
    if (['EXECUTION_FX_STALE', 'EXECUTION_FX_MISSING', 'EXECUTION_FX_INPUT_TIME_SKEW', 'PERSONAL_FX_STALE', 'PERSONAL_FX_MISSING', 'PERSONAL_FX_INPUT_TIME_SKEW'].includes(error.code)) {
      return '환율 갱신을 기다리고 있어요. 잠시 후 다시 주문해 주세요.'
    }
    const messages: Record<string, string> = { ...orderPriceErrors, ORDERS_PAUSED: '지금은 신규 주문을 잠시 받지 않아요. 조회와 미체결 주문 취소는 그대로 할 수 있어요.', PERSONAL_PRODUCT_DISABLED: '거래가 중지된 상품입니다.', PERSONAL_BUY_SCOPE_EXCLUDED: '신규 매수는 상장 주식·ETF·OpenAI 추종 상품만 가능합니다. 보유 수량은 매도할 수 있습니다.', INSUFFICIENT_PERSONAL_AVAILABLE_QUANTITY: '매도 가능한 수량이 부족합니다. 미체결 주문의 예약 수량을 확인해 주세요.', INVALID_PERSONAL_QUANTITY: '상품의 최소 단위와 최대 수량을 확인해 주세요.', PERSONAL_ORDER_KEY_CONFLICT: '기존 주문과 요청 내용이 다릅니다. 주문 내역을 확인해 주세요.', EXIT_TRIGGER_ALREADY_REACHED: '현재 매도 호가가 이미 손절가 이하이거나 익절가 이상입니다. 가격을 다시 정해 주세요.', EXIT_ORDER_ALREADY_ACTIVE: '이 매수 주문에는 이미 손절·익절이 걸려 있습니다.', EXIT_ORDER_NOT_AMENDABLE: '이미 발동했거나 끝난 손절·익절은 바꿀 수 없습니다.', EXIT_ORDER_LIMIT_REACHED: '손절·익절은 동시에 100개까지 걸 수 있습니다.', EXIT_SOURCE_NOT_FILLED: '체결되지 않고 끝난 주문에는 손절·익절을 걸 수 없습니다.', EXIT_SOURCE_NOT_BUY: '매수 주문에만 손절·익절을 걸 수 있습니다.', EXIT_ORDER_KEY_CONFLICT: '기존 요청과 내용이 다릅니다. 손절·익절 목록을 확인해 주세요.', INVALID_PERSONAL_EXIT_REQUEST: '손절가는 익절가보다 낮은 양수로 입력해 주세요.' }
    return messages[error.code] ?? `${memberError(error)} (${error.code})`
  }
  return '응답을 확인하지 못했습니다. 같은 주문으로 다시 확인해 주세요.'
}
const pendingKey = (member: string) => `orne:personal:pending:${member}`
export function readPending(member: string): OrderRequest | null {
  const raw = sessionStorage.getItem(pendingKey(member))
  if (!raw) return null
  const parsed = JSON.parse(raw) as OrderRequest
  if (!parsed.clientKey || !parsed.productId || parsed.mode !== 'simulation') throw new Error('INVALID_PENDING_ORDER')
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
