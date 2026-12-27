import Decimal from 'decimal.js'
import { marketBinding } from '../market/api'
import { isHalted } from '../trading/halt'
import type { Followed, LivePrice } from '../trading/live-prices'
import type { Position, Valuation, ValuationSummary } from './api'

const Money = Decimal.clone({ precision: 80 })
const sum = (a?: string | null, b?: string | null) => a != null && b != null ? new Money(a).plus(b) : null
const difference = (a?: string | null, b?: string | null) => a != null && b != null ? new Money(a).minus(b) : null

/** The quote of the 현재가 column: a won holding of a dollar instrument reads its won quote. */
export const holdingQuoteId = (p: Pick<Position, 'instrumentId' | 'currency'>) =>
  p.currency === 'KRW' && marketBinding(p.instrumentId)?.currency === 'USD' ? `${p.instrumentId}|KRW` : p.instrumentId

export function followedHoldings(items: readonly Valuation[]): Followed[] {
  return items.map(({ position: p, reporting }) => ({ id: holdingQuoteId(p), currency: p.currency, inWon: p.currency === 'USD', seed: p.currency === 'USD' ? reporting?.rate : undefined }))
}

/**
 * What a holding is worth at the price orders fill at: price × quantity, before any sell fee. The server
 * gives the quantity and the cost (from one answer, so they always belong together), the whole value
 * of a halted holding, the value until the first price arrives, and the won value while there is no rate.
 */
export function valuedHolding({ position: p, value, evidence, reporting }: Valuation, { price, rate }: LivePrice) {
  const live = isHalted(evidence) ? null : price
  if (!live) return { proceeds: value?.netProceeds, krw: reporting?.netProceedsKrw, pnl: value?.unrealizedNet, percent: value?.netReturnPercent }
  const proceeds = live.mul(p.quantity)
  const cost = sum(p.cost, p.unallocatedBuyFee) ?? difference(value?.netProceeds, value?.unrealizedNet)
  const pnl = cost && proceeds.minus(cost)
  return {
    proceeds: proceeds.toFixed(), pnl: pnl?.toFixed(), percent: pnl && cost?.gt(0) ? pnl.div(cost).mul(100).toFixed() : null,
    krw: p.currency === 'KRW' ? proceeds.toFixed() : rate ? proceeds.mul(rate).toFixed() : reporting?.netProceedsKrw,
  }
}

/** Said beside the server's own total when it leaves holdings out; the total added up on screen never does. */
export const partialTotalNote = '일부 종목은 시세를 확인하지 못해 빠져 있어요.'

type PracticeTotals = Pick<ValuationSummary, 'netProceedsKrw' | 'unrealizedNetKrw' | 'netReturnPercent'>
/**
 * Totals of the holdings on screen, from the amounts the rows show (in whole won, so they add up).
 * Null when a page is still unread or a holding has no won value: then the server's own summary and
 * its status stand, never a part of the holdings as if it were all of them.
 */
export function practiceTotals(items: readonly Valuation[], complete: boolean, price: (id: string) => LivePrice): PracticeTotals | null {
  if (!complete || !items.length) return null
  let total = new Money(0), cost: Decimal | null = new Money(0)
  for (const item of items) {
    const { krw } = valuedHolding(item, price(holdingQuoteId(item.position)))
    if (krw == null) return null
    total = total.plus(new Money(krw).toDecimalPlaces(0, Decimal.ROUND_HALF_UP))
    const server = item.reporting
    // Unknown when a past exchange rate is missing; the server leaves the profit out too.
    const basis: Decimal | null = server?.history?.remainingBasisKrw != null ? new Money(server.history.remainingBasisKrw) : difference(server?.netProceedsKrw, server?.unrealizedNetKrw)
    cost = cost && basis && cost.plus(basis)
  }
  const pnl = cost && total.minus(cost)
  return { netProceedsKrw: total.toFixed(), unrealizedNetKrw: pnl?.toFixed() ?? null,
    netReturnPercent: pnl && cost?.gt(0) ? pnl.div(cost).mul(100).toFixed() : null }
}
