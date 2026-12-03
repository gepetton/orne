import { hyperliquidDomesticSource } from '../market/domestic-stock-view-format'
import type { AttachedExit, ExitEstimate } from './attached-exit'
import type { AttachedExitHistory } from './exit-orders'
import type { AutoFxEstimate } from './fx'
import type { Product } from './api'
export type FuturesProduct = Product & { executionInstrumentId?: string | null; maxLeverage: number; configurationComplete: boolean; tradingEnabled: boolean; maintenanceMarginRate: string; totalLiquidationFeeRate: string; collateralMode: string }
export function futuresEntrySourceIssue(product: FuturesProduct) {
  const expected = hyperliquidDomesticSource(product.instrumentId)
  return expected && product.executionInstrumentId !== expected
    ? 'Hyperliquid 호가 연결 전까지 신규 주문을 받지 않습니다.'
    : null
}

export type FuturesBody = { attachedExit?: AttachedExit; autoFx?: { quoteId: string; maxDebitAmount: string }; clientKey: string; productRuleId: string; quantity: string; leverage: number; side: 'long' | 'short'; mode: 'simulation' }
export type FuturesCommand =
  | { kind: 'market'; label: string; body: FuturesBody }
  | { kind: 'limit'; label: string; body: FuturesBody & { timeInForce: 'GTC'; limitPrice: string; reduceOnly: boolean } }
  | { kind: 'exit'; label: string; marginId: string; body: { clientKey: string; quantity: string; mode: 'simulation' } }
export type FuturesOrder = { entryId?: string | null; attachedExit?: AttachedExitHistory | null; id: string; productRuleId: string; side: string; leverage: number; quantity: string; closedQuantity: string; openedQuantity: string; filledQuantity: string; cancelledQuantity: string; status: string; reason: string | null; createdAt: string }
export type FuturesLimit = { attachedExit?: AttachedExitHistory | null; id: string; sequence: number; productRuleId: string; side: string; leverage: number; reduceOnly: boolean; quantity: string; remainingQuantity: string; filledQuantity: string; cancelledQuantity: string; limitPrice: string; currency: string; reservedAmount: string; status: string; createdAt: string }
export type FuturesPosition = { entryNotional?: string; marginId: string; productRuleId: string; currency: string; side: string; quantity: string; averageEntryPrice: string; postedMargin: string; contributedMargin: string }
export type FuturesLimitPreview = { attachedExit?: ExitEstimate | null; productRuleId: string; currency: string; requiredAmount: string; shortfall: string; openingReserve: string; fx: AutoFxEstimate | null }
export type FuturesPreview = { attachedExit?: ExitEstimate | null; productRuleId: string; fx: AutoFxEstimate | null; currency: string; closedQuantity: string; openedQuantity: string; releasedMargin: string; realizedPnl: string; closingFee: string; cashReturn: string; initialMargin: string; openingFee: string; openingRequiredCash: string; additionalCashRequired: string; availableCash: string; cashShortfall: string; affordable: boolean; sourceAt: string; estimatedFilledQuantity: string; unfilledQuantity: string }
export type FuturesExit = { id: string; marginId: string; currency: string; quantity: string; price: string; releasedMargin: string; realizedPnl: string; fee: string; cashReturn: string; remainingQuantity: string; remainingMargin: string; exitedAt: string }
export type ExitPreview = Omit<FuturesExit, 'id' | 'exitedAt'> & { sourceAt: string; tradingEnabled: boolean }
export type RiskPreview = { currency: string; price: string; pricePnl: string; postedMargin: string; equity: string; maintenanceMargin: string; liquidationThreshold: string; liquidationRequired: boolean; exitFee: string; exitReturn: string; sourceAt: string }
export type FuturesEntry = { instrumentId?: string; id: string; code: string; currency: string; side: string; quantity: string; leverage: number; price: string; initialMargin: string; openingFee: string; openedAt: string; margin: { id: string; status: string; postedBalance: string } }
export type FuturesReceipt = { kind: 'market'; value: FuturesOrder } | { kind: 'limit'; value: FuturesLimit } | { kind: 'exit'; value: FuturesExit }
export function futuresQuantityUnit(unit: string | undefined) {
  return unit === 'quoted_contract_unit' || unit === 'contract' ? '계약' : unit ?? ''
}

export const futuresSide = (side?: string | null) => side === 'long' ? '롱' : side === 'short' ? '숏' : '—'
export const futuresKey = (member: string, id: string) => `orne:arena:futures-pending:${member}:${id}`
export function readFuturesCommand(member: string, id: string): FuturesCommand | null {
  const raw = sessionStorage.getItem(futuresKey(member, id)); if (!raw) return null
  const c = JSON.parse(raw) as FuturesCommand
  if (!c || !['market', 'limit', 'exit'].includes(c.kind) || typeof c.label !== 'string' || !c.body || typeof c.body.clientKey !== 'string' || typeof c.body.quantity !== 'string' || c.body.mode !== 'simulation' || (c.kind === 'exit' ? typeof c.marginId !== 'string' : typeof c.body.productRuleId !== 'string' || !['long', 'short'].includes(c.body.side) || !Number.isInteger(c.body.leverage))) throw new Error('INVALID_PENDING_FUTURES')
  if (c.kind === 'limit' && (c.body.timeInForce !== 'GTC' || typeof c.body.limitPrice !== 'string' || typeof c.body.reduceOnly !== 'boolean')) throw new Error('INVALID_PENDING_FUTURES')
  return c
}
