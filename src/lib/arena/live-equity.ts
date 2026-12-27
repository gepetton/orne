import Decimal from 'decimal.js'
import { personalAsset } from '../personal/api'
import { holdingQuoteId } from '../personal/live-holdings'
import type { Followed, LivePrice } from '../trading/live-prices'

type ValuationExit = { ruleId: string; marketId: string; quantity: string; currency: string; kind?: string; exitPrice: string; netProceeds: string; valuationBasis?: string | null; haltedAt?: string | null; sourceAt?: string | null }
type Conversion = { currency: string; fxRate: string; cashBeforeExits?: string }
export type AccountValuation = {
  competitionId: string; competitionStatus: string; reportingCurrency: string; evaluatedAt: string
  valuation: { status: string; reason: string | null; equityKrw: string | null; exits: ValuationExit[]; currencies: Conversion[] }
}

const Money = Decimal.clone({ precision: 80 })
const number = /^\d+(\.\d+)?$/

/** Halted holdings in the server valuation, by product rule: the price used and its time. */
export type HaltedLeg = { at: string | null; price: string }
export function haltedLegs(snapshot?: AccountValuation) {
  const legs = new Map<string, HaltedLeg>()
  for (const leg of Array.isArray(snapshot?.valuation.exits) ? snapshot.valuation.exits : []) {
    if (leg.valuationBasis === 'pre_halt' && number.test(leg.exitPrice)) legs.set(leg.ruleId, { at: leg.sourceAt ?? null, price: leg.exitPrice })
  }
  return legs
}

export type Holding = { instrumentId: string; currency: string }
const legHolding = (leg: ValuationExit): Holding | null => {
  const instrumentId = typeof leg.marketId === 'string' ? personalAsset(leg)?.id : undefined
  return instrumentId ? { instrumentId, currency: leg.currency } : null
}
const accountHoldings = (snapshot?: AccountValuation) => (snapshot?.valuation.exits ?? []).flatMap(leg => legHolding(leg) ?? [])
/** The rate the server ranks with. No other one converts dollars here, so the total agrees with the leaderboard. */
const serverRate = (snapshot: AccountValuation | undefined, currency: string) => {
  const rate = snapshot?.valuation.currencies.find(row => row.currency === currency)?.fxRate
  return currency === 'KRW' ? '1' : rate && number.test(rate) ? rate : null
}

/** Everything the account total and the rows on screen need a price for. */
export function followedArena(snapshot: AccountValuation | undefined, rows: readonly Holding[]): Followed[] {
  return [...new Map([...accountHoldings(snapshot), ...rows].map(item => [holdingQuoteId(item), { id: holdingQuoteId(item), currency: item.currency }])).values()]
}

/** Price × quantity, before any sell fee. The server's value stands for a halted holding and until the first price. */
function legValue(snapshot: AccountValuation | undefined, leg: ValuationExit | undefined, quantity: string, currency: string, { price }: LivePrice) {
  const fx = serverRate(snapshot, currency)
  const halted = leg?.valuationBasis === 'pre_halt'
  if (price && !halted) {
    const proceeds = price.mul(quantity)
    return { proceeds, krw: fx ? proceeds.mul(fx) : null }
  }
  // Right after a fill the holding is newer than the valuation. A split changes a halted holding before its price.
  if (!leg || !number.test(leg.netProceeds) || (!halted && !new Money(leg.quantity).eq(quantity))) return null
  const proceeds = new Money(leg.netProceeds)
  return { proceeds, krw: fx ? proceeds.mul(fx) : null }
}
/** One holding on screen, by its product rule. */
export function arenaHolding(snapshot: AccountValuation | undefined, rule: string, quantity: string, currency: string, live: LivePrice) {
  return legValue(snapshot, snapshot?.valuation.exits.find(item => item.ruleId === rule && (item.kind == null || item.kind === 'spot')), quantity, currency, live)
}

/** Cash plus every holding at the price orders fill at, in won. Quantities and cash come from one server answer; without all of them its own total stands. */
export function accountEquity(snapshot: AccountValuation, price: (id: string) => LivePrice): string | null {
  const { exits, currencies, equityKrw, status } = snapshot.valuation
  if (status !== 'available') return null
  if (!currencies.length) return equityKrw
  let total = new Money(0)
  for (const row of currencies) {
    const rate = serverRate(snapshot, row.currency)
    if (!rate || !number.test(row.cashBeforeExits ?? '')) return equityKrw
    total = total.plus(new Money(row.cashBeforeExits ?? 0).mul(rate))
  }
  for (const leg of exits) {
    // Without its cash row the answer cannot be added up. Contests that had futures send other kinds, worth what the server says.
    if (!currencies.some(row => row.currency === leg.currency)) return equityKrw
    const holding = leg.kind == null || leg.kind === 'spot' ? legHolding(leg) : null
    const value = legValue(snapshot, leg, leg.quantity, leg.currency, holding ? price(holdingQuoteId(holding)) : { price: null, rate: null })
    if (!value?.krw) return equityKrw
    total = total.plus(value.krw)
  }
  return total.toFixed()
}

/** Whether an earlier valuation still describes the account: no order fills without moving cash. */
export function sameCash(snapshot: AccountValuation, balances: readonly { currency: string; totalCash: string }[]) {
  const cash = new Map(snapshot.valuation.currencies.map(row => [row.currency, row.cashBeforeExits]))
  const amount = (value?: string) => new Money(value != null && number.test(value) ? value : 0)
  return balances.every(row => amount(row.totalCash).eq(amount(cash.get(row.currency))))
}
