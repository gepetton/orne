export type ExitKind = 'spot' | 'leverage'
export type ExitTarget = { id: string; label: string; currency: string; direction: 'long' | 'short'; quantity: string; entryPrice?: string }
export type ConditionalBody = { clientKey: string; quantity: string; mode: 'simulation'; stopLoss?: string; takeProfit?: string } & ({ productRuleId: string } | { positionId: string })
export type PendingCondition = { kind: ExitKind; target: ExitTarget; body: ConditionalBody }
export type ConditionalOrder = {
  id: string; sequence: number; productRuleId: string; positionId?: string; direction?: string
  quantity: string; monitoredQuantity: string; stopLoss: string | null; takeProfit: string | null; currency: string
  iocOrderId?: string | null; triggerBasis: string; status: string; expiresAt: string; triggerKind: string | null; triggerPrice?: string | null; triggerBid?: string | null
  submittedQuantity: string | null; filledQuantity: string | null; cancelledQuantity: string | null; executionStatus: string | null; reason: string | null; lastError: string | null
}
export const conditionKey = (member: string, id: string, kind: ExitKind) => `orne:arena:condition:${member}:${id}:${kind}`
export function restoreCondition(key: string, kind: ExitKind): PendingCondition | null {
  const raw = sessionStorage.getItem(key); if (!raw) return null
  const p = JSON.parse(raw) as PendingCondition
  if (!p || p.kind !== kind || !p.target || typeof p.target.id !== 'string' || typeof p.target.label !== 'string' || typeof p.target.currency !== 'string' || !['long', 'short'].includes(p.target.direction) || !p.body || p.body.mode !== 'simulation' || typeof p.body.clientKey !== 'string' || typeof p.body.quantity !== 'string'
    || (kind === 'spot' ? !('productRuleId' in p.body) || p.body.productRuleId !== p.target.id : !('positionId' in p.body) || p.body.positionId !== p.target.id)
    || (!p.body.stopLoss && !p.body.takeProfit) || (p.body.stopLoss !== undefined && typeof p.body.stopLoss !== 'string') || (p.body.takeProfit !== undefined && typeof p.body.takeProfit !== 'string')) throw new Error('INVALID_PENDING_CONDITION')
  return p
}
export const conditionalStatus = (value: string) => ({ mixed: '일부 처리', armed: '조건 대기', triggered: '조건 발동 후 체결 처리 중', completed: '처리 완료', cancelled: '취소', expired: '만료', rejected: '거절' }[value] ?? value)

export type AttachedExitHistory = {
  priceTick?: string | null; mode: 'percent' | 'price'; currency: string; stopLoss: string | null; takeProfit: string | null; status: string
  parentRemainingQuantity?: string; openedQuantity?: string; protectedQuantity?: string; parentError?: string | null
  legs: { remainingQuantity?: string; filledQuantity?: string | null; cancelledQuantity?: string | null; conditionId: string; status: string; quantity: string; triggerKind: string | null; iocOrderId: string | null }[]
}
