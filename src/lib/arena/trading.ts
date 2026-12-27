import { orderPriceMessages } from "../account/order-price-filters"
import type { AutoFxEstimate } from './fx'
import { MemberApiError } from '../account/api'
import { competitionPath, arenaError } from './api'
import { placeArenaOrder } from './arena-notices'
import type { Reserved, ReservedRequest } from '../trading/reserved-order'
export const tradingPath = (id: string) => `/me${competitionPath(id)}`
export type Position = { productRuleId: string; code: string; instrumentId: string; currency: string; unit: string; quantity: string; reservedQuantity: string; availableQuantity: string }
type OrderBase = { clientKey: string; productRuleId: string; side: 'buy' | 'sell'; quantity: string; mode: 'simulation'; autoFx?: { quoteId: string; maxDebitAmount: string } }
type MarketOrder = OrderBase & { type: 'market'; timeInForce: 'IOC'; worstPrice?: string; expiresAt?: string }
type LimitOrder = OrderBase & ReservedRequest & { timeInForce: 'GTC'; limitPrice: string }
export type PendingOrder = { kind: 'market'; body: MarketOrder } | { kind: 'limit'; body: LimitOrder }
export type IocReceipt = { executionId?: string | null; id: string; productRuleId: string; side: string; requestedQuantity: string; filledQuantity: string; cancelledQuantity: string; currency: string; price: string; status: string; reason: string | null; createdAt: string; conversion?: { id: string; fromCurrency: string; toCurrency: string; debitedAmount: string; feeAmount: string; creditedAmount: string } | null }
export type LimitReceipt = { reserved?: Reserved | null; cancelReason?: string | null; id: string; sequence: number; productRuleId: string; side: string; quantity: string; remainingQuantity: string; filledQuantity: string; cancelledQuantity: string; limitPrice: string; currency: string; status: string; expiresAt: string; createdAt: string; conversion?: IocReceipt['conversion'] }
export type Receipt = { kind: 'market'; order: IocReceipt } | { kind: 'limit'; order: LimitReceipt }
export type Execution = { id: string; code: string; side: string; quantity: string; currency: string; price: string; grossAmount: string; feeAmount: string; executedAt: string
  /** The holding was closed by the valuation at the end of the contest, not by a sale. */
  endSettlement?: boolean }
export type ExecutionDetail = Execution & { unit: string; cashAmount: string; marketId: string; bid: string; ask: string; sourceAt: string; receivedAt: string; reportingCurrency: string; reportingRate: string | null }
export type FundingPreview = { productRuleId: string; currency: string; estimatedFilledQuantity?: string; unfilledQuantity?: string; cashAmount: string; availableAmount: string; shortfall: string; sourceAt?: string; fx?: AutoFxEstimate | null }
export type SellPreview = { currency: string; estimatedFilledQuantity: string; unfilledQuantity: string; price: string; grossAmount: string; feeAmount: string; cashAmount: string; sourceAt: string }
const key = (member: string, competition: string) => `orne:arena:pending:${member}:${competition}`
export function loadPending(member: string, competition: string): PendingOrder | null {
  const raw = sessionStorage.getItem(key(member, competition))
  if (!raw) return null
  const value = JSON.parse(raw) as PendingOrder
  if (!value || !['market', 'limit'].includes(value.kind) || !value.body?.clientKey || !value.body?.productRuleId || value.body?.mode !== 'simulation' || !['buy', 'sell'].includes(value.body?.side) || typeof value.body.quantity !== 'string' || (value.kind === 'market' ? value.body.timeInForce !== 'IOC' || value.body.type !== 'market' : value.body.timeInForce !== 'GTC' || typeof value.body.limitPrice !== 'string')) throw new Error('INVALID_PENDING')
  return value
}
export const savePending = (member: string, competition: string, order: PendingOrder) => sessionStorage.setItem(key(member, competition), JSON.stringify(order))
export const clearPending = (member: string, competition: string) => sessionStorage.removeItem(key(member, competition))
export async function submitOrder(id: string, pending: PendingOrder): Promise<Receipt> {
  return pending.kind === 'market'
    ? { kind: 'market', order: await placeArenaOrder<IocReceipt>(id, 'spot', `${tradingPath(id)}/spot-orders`, pending.body) }
    : { kind: 'limit', order: await placeArenaOrder<LimitReceipt>(id, 'spot-limit', `${tradingPath(id)}/spot-limit-orders`, pending.body) }
}
export function tradingError(e: unknown, reservedOpen = false) {
  if (e instanceof MemberApiError) {
    const messages: Record<string, string> = { ...orderPriceMessages(reservedOpen), EXECUTION_FX_PUBLICATION_UNAVAILABLE: '지금은 환율을 확인할 수 없어 주문할 수 없어요.', ORDERS_PAUSED: '지금은 신규 주문을 잠시 받지 않아요. 조회와 미체결 주문 취소는 그대로 할 수 있어요.', 
      ARENA_ASSET_CLOSE_ONLY: '이 종목은 기존 보유분만 정리할 수 있어요.',
      INSUFFICIENT_POSITION_QUANTITY: '보유 포지션 수량이 부족해요. 최신 보유 수량을 확인해 주세요.', INSUFFICIENT_SPOT_QUANTITY: '매도 가능한 수량이 부족해요. 미체결 주문의 예약 수량을 확인해 주세요.', INSUFFICIENT_AVAILABLE_BALANCE: '주문 통화의 가용 잔액이 부족해요.', INSUFFICIENT_CASH: '주문 통화의 가용 잔액이 부족해요.', INVALID_SPOT_QUANTITY: '수량 단위와 최대 수량을 확인해 주세요.', ORDER_EXPIRED: '주문 확인 시간이 지났어요. 현재 호가로 다시 확인해 주세요.', SIMULATION_QUOTE_STALE: '최신 호가를 확인하지 못했어요. 잠시 후 다시 확인해 주세요.', SOURCE_POLICY_UNRESOLVED: '이 상품의 모의매매가 아직 활성화되지 않았어요.' }
    return messages[e.code] ?? `${arenaError(e)} (${e.code})`
  }
  return '응답을 확인하지 못했어요. 같은 주문으로 다시 확인해 주세요.'
}
export const statusLabel = (status: string) => ({ watching: '감시 중', open: '대기 중', filled: '전량 체결', partially_filled: '부분 체결', cancelled: '취소', expired: '만료' }[status] || status)
