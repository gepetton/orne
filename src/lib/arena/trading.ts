import { requireEntryExitSupport, type AttachedExit, type ExitEstimate } from './attached-exit'
import type { AttachedExitHistory } from './exit-orders'
import { orderPriceErrors } from "../account/order-price-filters"
import type { AutoFxEstimate } from './fx'
import { MemberApiError } from '../account/api'
import { orderOutcome } from '../account/order-outcome'
import { competitionPath, arenaError } from './api'
import { placeArenaOrder } from './arena-notices'
export const tradingPath = (id: string) => `/me${competitionPath(id)}`
export type Position = { productRuleId: string; code: string; instrumentId: string; currency: string; unit: string; quantity: string; reservedQuantity: string; availableQuantity: string }
export type OrderBase = { attachedExit?: AttachedExit; clientKey: string; productRuleId: string; side: 'buy' | 'sell'; quantity: string; mode: 'simulation'; autoFx?: { quoteId: string; maxDebitAmount: string } }
export type MarketOrder = OrderBase & { type: 'market'; timeInForce: 'IOC'; worstPrice?: string; expiresAt?: string }
export type LimitOrder = OrderBase & { timeInForce: 'GTC'; limitPrice: string }
export type PendingOrder = { kind: 'market'; body: MarketOrder } | { kind: 'limit'; body: LimitOrder }
export type IocReceipt = { executionId?: string | null; attachedExit?: AttachedExitHistory | null; id: string; productRuleId: string; side: string; requestedQuantity: string; filledQuantity: string; cancelledQuantity: string; currency: string; price: string; status: string; reason: string | null; createdAt: string; conversion?: { id: string; fromCurrency: string; toCurrency: string; debitedAmount: string; feeAmount: string; creditedAmount: string } | null }
export type LimitReceipt = { attachedExit?: AttachedExitHistory | null; id: string; sequence: number; productRuleId: string; side: string; quantity: string; remainingQuantity: string; filledQuantity: string; cancelledQuantity: string; limitPrice: string; currency: string; status: string; expiresAt: string; createdAt: string; conversion?: IocReceipt['conversion'] }
export type Receipt = { kind: 'market'; order: IocReceipt } | { kind: 'limit'; order: LimitReceipt }
export type Execution = { id: string; code: string; side: string; quantity: string; currency: string; price: string; grossAmount: string; feeAmount: string; executedAt: string }
export type ExecutionDetail = Execution & { unit: string; cashAmount: string; marketId: string; bid: string; ask: string; sourceAt: string; receivedAt: string; reportingCurrency: string; reportingRate: string | null }
export type FundingPreview = { attachedExit?: ExitEstimate | null; productRuleId: string; currency: string; estimatedFilledQuantity?: string; unfilledQuantity?: string; cashAmount: string; availableAmount: string; shortfall: string; sourceAt?: string; fx?: AutoFxEstimate | null }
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
  if (pending.body.attachedExit) await requireEntryExitSupport()
  return pending.kind === 'market'
    ? { kind: 'market', order: await placeArenaOrder<IocReceipt>(id, 'spot', `${tradingPath(id)}/spot-orders`, pending.body) }
    : { kind: 'limit', order: await placeArenaOrder<LimitReceipt>(id, 'spot-limit', `${tradingPath(id)}/spot-limit-orders`, pending.body) }
}
/** The first try's failure leaves nothing to resend: refused, or already held under the same key. */
export function terminalFailure(e: unknown) {
  return orderOutcome(e, false) !== 'unknown'
}
export function tradingError(e: unknown) {
  if (e instanceof MemberApiError) {
    const messages: Record<string, string> = { ...orderPriceErrors, ORDERS_PAUSED: '지금은 신규 주문을 잠시 받지 않아요. 조회와 미체결 주문 취소는 그대로 할 수 있어요.', 
      INVALID_ATTACHED_EXIT: '손절과 익절 값을 확인해 주세요.', ATTACHED_EXIT_OPENING_ONLY: '신규 진입 주문에만 조건을 설정할 수 있어요.',
      ATTACHED_EXIT_KEY_CONFLICT: '같은 주문의 기존 조건과 일치하지 않아요.', ATTACHED_EXIT_TICK_UNAVAILABLE: '발동 가격 단위를 확인할 수 없어요.',
      ATTACHED_EXIT_UNREPRESENTABLE: '이 조건은 유효한 발동가로 계산할 수 없어요.', ATTACHED_EXIT_UNAVAILABLE: '조건부 주문을 접수할 수 없어요.',
      ARENA_FUTURES_SOURCE_CLOSE_ONLY: '기존 포지션의 수량만 줄일 수 있어요.',
      ARENA_ASSET_CLOSE_ONLY: '이 종목은 기존 보유분만 정리할 수 있어요.',
      REDUCE_ONLY_POSITION_REQUIRED: '종료할 보유 포지션이 없어요.',
      REDUCE_ONLY_DIRECTION_MISMATCH: '포지션 방향이 변경됐어요. 현재 포지션을 확인해 주세요.',
      REDUCE_ONLY_QUANTITY_EXCEEDED: '대기 중인 종료 주문을 포함하면 보유 수량을 초과해요.',
      EXIT_ORDER_ALREADY_ACTIVE: '이미 등록한 조건 주문이 있습니다. 기존 조건을 취소한 뒤 다시 설정해 주세요.', EXIT_TRIGGER_ALREADY_REACHED: '이미 발동 조건에 도달한 가격입니다. 현재 호가를 확인하고 가격을 수정해 주세요.', INSUFFICIENT_POSITION_QUANTITY: '보유 포지션 수량이 부족합니다. 최신 보유 수량을 확인해 주세요.', INSUFFICIENT_SPOT_QUANTITY: '매도 가능한 수량이 부족합니다. 미체결 주문의 예약 수량을 확인해 주세요.', INSUFFICIENT_AVAILABLE_BALANCE: '주문 통화의 가용 잔액이 부족합니다.', INSUFFICIENT_CASH: '주문 통화의 가용 잔액이 부족합니다.', INVALID_SPOT_QUANTITY: '수량 단위와 최대 수량을 확인해 주세요.', ORDER_EXPIRED: '주문 확인 시간이 지났습니다. 현재 호가로 다시 확인해 주세요.', SIMULATION_QUOTE_STALE: '최신 호가를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.', SOURCE_POLICY_UNRESOLVED: '이 상품의 모의매매가 아직 활성화되지 않았습니다.' }
    return messages[e.code] ?? `${arenaError(e)} (${e.code})`
  }
  return '응답을 확인하지 못했습니다. 같은 주문으로 결과를 다시 확인해 주세요.'
}
export const statusLabel = (status: string) => ({ open: '접수', filled: '전량 체결', partially_filled: '부분 체결', cancelled: '취소', expired: '만료' }[status] || status)
