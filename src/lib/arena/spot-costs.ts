import Decimal from 'decimal.js'
import type { SplitAdjustment } from '../trading/split'

const Money = Decimal.clone({ precision: 80 })
/** `amount` includes the buy fees; `gross`, for the average price, does not. Null when a fill came without it. */
export type Cost = { quantity: Decimal; amount: Decimal; gross: Decimal | null }
export type Fill = { id?: string; executedAt?: string; sequence: number; productRuleId: string; currency: string; side: string; quantity: string; cashAmount: string; grossAmount?: string }

/** Average purchase price, as the practice server gives it: before fees, to 18 decimals. */
export const averagePrice = ({ quantity, gross }: Cost) =>
  gross && quantity.gt(0) ? gross.div(quantity).toDecimalPlaces(18, Decimal.ROUND_HALF_UP).toFixed() : null

/**
 * Remaining purchase cost of each holding, rebuilt from the fills in order. A share split changes the
 * quantity and not the cost; its remainder is an ordinary sale just before it.
 */
export function spotCosts(fills: readonly Fill[], adjustments: readonly SplitAdjustment[] = []) {
  const costs = new Map<string, Cost>()
  const splits = [...adjustments].reverse()
  function split(item: SplitAdjustment) {
    splits.splice(splits.indexOf(item), 1)
    const id = item.productRuleId + '/' + item.currency
    const held = costs.get(id), after = new Money(item.afterQuantity)
    const before = new Money(item.beforeQuantity).minus(item.remainderQuantity)
    if (!(held?.quantity ?? new Money(0)).eq(before)) throw new Error('Invalid split balance')
    if (after.isZero()) costs.delete(id)
    else if (held) costs.set(id, { ...held, quantity: after })
  }
  /** Splits of a rule happen in order, and one with a remainder waits for that sale. */
  function settle(ready: (item: SplitAdjustment) => boolean, rule?: string) {
    for (;;) {
      const item = splits.find(s => rule === undefined || s.productRuleId === rule)
      if (!item || !ready(item)) return
      split(item)
    }
  }
  for (const fill of fills) {
    const id = fill.productRuleId + '/' + fill.currency
    settle(item => !item.remainderExecutionId && Date.parse(item.adjustedAt) <= Date.parse(fill.executedAt ?? ''), fill.productRuleId)
    const held = costs.get(id) ?? { quantity: new Money(0), amount: new Money(0), gross: new Money(0) }
    const q = new Money(fill.quantity)
    if (!q.gt(0)) throw new Error('Invalid execution quantity')
    if (fill.side === 'buy') costs.set(id, { quantity: held.quantity.plus(q), amount: held.amount.plus(fill.cashAmount),
      gross: held.gross && fill.grossAmount != null ? held.gross.plus(fill.grossAmount) : null })
    else if (fill.side === 'sell' && held.quantity.gte(q)) {
      const remaining = held.quantity.minus(q)
      if (remaining.isZero()) costs.delete(id)
      else costs.set(id, { quantity: remaining, amount: held.amount.mul(remaining).div(held.quantity),
        gross: held.gross && held.gross.mul(remaining).div(held.quantity) })
    } else throw new Error('Invalid execution balance')
    const sold = splits.find(s => s.productRuleId === fill.productRuleId)
    if (sold?.remainderExecutionId && sold.remainderExecutionId === fill.id) split(sold)
  }
  settle(item => !item.remainderExecutionId)
  if (splits.length) throw new Error('Invalid split balance')
  return costs
}
