import Decimal from 'decimal.js'
import { formatTradeQuantity } from '../trading-format'

/**
 * The notice for an order the server took, from the quantities in its answer only. An immediate
 * (market) order can fill in part or not at all: say so instead of a plain "placed". `sent` is the
 * product of that order, or null when the ticket shows another one: the quantities then stay exact.
 */
export function placedNotice({ filledQuantity: filled, cancelledQuantity: cancelled }: { filledQuantity: string; cancelledQuantity: string }, sent: { quantityStep: string; unit: string } | null): { message: string; settledInFull: boolean } {
  const quantity = (value: string) => sent ? `${formatTradeQuantity(value, sent.quantityStep)}${sent.unit}` : new Decimal(value).toFixed()
  const done = new Decimal(filled), dropped = new Decimal(cancelled)
  if (dropped.gt(0) && done.isZero()) return { message: '주문이 체결되지 않고 취소됐어요.', settledInFull: false }
  if (dropped.gt(0)) return { message: `일부만 체결됐어요. 체결 ${quantity(filled)} · 취소 ${quantity(cancelled)}`, settledInFull: false }
  return { message: '주문이 접수됐어요.', settledInFull: true }
}
export const partialNoticeMs = 7000
