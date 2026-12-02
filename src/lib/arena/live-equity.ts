import Decimal from 'decimal.js'
import { createContext, useContext, useEffect, useState } from 'react'
import { MarketContext, type MarketQuoteStore } from '../market/state'
import { marketBinding } from '../market/api'
import { hyperliquidDomesticSource } from '../market/domestic-stock-view-format'
import { personalAsset } from '../personal/api'

export const HoldingChartContext = createContext<{ id?: string; store: MarketQuoteStore } | null>(null)

export type ValuationExit = { ruleId: string; marginId: string | null; executionInstrumentId?: string | null; marketId: string; quantity: string; currency: string; kind: string; exitSide: string; exitFee: string; exitPrice: string; netProceeds: string }
type Conversion = { currency: string; fxRate: string; fxFeeRate: string; fxExpiresAt: string | null }
export type AccountValuation = {
  competitionId: string; competitionStatus: string; reportingCurrency: string; evaluatedAt: string
  valuation: { status: string; reason: string | null; equityKrw: string | null; exits: ValuationExit[]; currencies: Conversion[] }
}

const Money = Decimal.clone({ precision: 80 })
type Exposure = { id: string; currency: string; futuresExitPrice: Decimal | null; slope: Decimal; proceeds: Decimal; fx: Decimal; expires: number }
export function equityExposures(snapshot?: AccountValuation): Exposure[] {
  if (snapshot?.competitionStatus !== 'running' || snapshot.valuation.status !== 'available') return []
  const { exits, currencies } = snapshot.valuation
  if (!Array.isArray(exits) || !Array.isArray(currencies)) return []
  const exposures: Exposure[] = []
  for (const leg of exits) {
    const id = typeof leg.marketId === 'string' ? personalAsset(leg)?.id : undefined
    if (!id || marketBinding(id)?.currency !== leg.currency || !['spot', 'perpetual'].includes(leg.kind)
        || !['buy', 'sell'].includes(leg.exitSide) || ![leg.quantity, leg.exitPrice, leg.exitFee, leg.netProceeds].every(v => /^\d+(\.\d+)?$/.test(v))) continue
    const expected = hyperliquidDomesticSource(marketBinding(id)?.instrumentId ?? null)
    if (leg.kind === 'perpetual' && expected && leg.executionInstrumentId !== expected) continue
    const price = new Money(leg.exitPrice)
    if (!price.gt(0)) continue
    let fx = new Money(1), expires = Infinity
    if (leg.currency !== 'KRW') {
      const conversion = currencies.find(c => c.currency === leg.currency)
      if (!conversion || ![conversion.fxRate, conversion.fxFeeRate].every(v => /^\d+(\.\d+)?$/.test(v))) continue
      fx = new Money(conversion.fxRate).mul(new Money(1).minus(conversion.fxFeeRate))
      expires = Date.parse(conversion.fxExpiresAt ?? '')
      if (!fx.gt(0) || !(expires > 0)) continue
    }
    const signedUnits = new Money(leg.quantity).mul(leg.exitSide === 'buy' ? -1 : 1)
    exposures.push({ id, currency: leg.currency, futuresExitPrice: leg.kind === 'perpetual' ? price : null, slope: signedUnits.minus(new Money(leg.exitFee).div(price)),
      proceeds: new Money(leg.netProceeds), fx, expires })
  }
  return exposures
}

// Server equity already includes open futures P&L at each leg's exit quote.
// Replace only that price contribution, preserving posted cash, funding and FX.
export function useLiveEquity(snapshot: AccountValuation | undefined, exposures: Exposure[]) {
  const list = useContext(MarketContext)
  const chart = useContext(HoldingChartContext)
  const store = chart?.store, selected = chart?.id
  const [estimate, setEstimate] = useState<{ snapshot: AccountValuation; amount: string }>()
  useEffect(() => {
    if (!snapshot?.valuation.equityKrw || !exposures.length) return
    const baseline = snapshot
    const base = new Money(snapshot.valuation.equityKrw)
    const evaluated = Date.parse(snapshot.evaluatedAt)
    const marks = new Map<string, { first: Decimal; current: Decimal; asOf: number }>()
    function refresh() {
      let total = base
      const now = Date.now()
      for (const leg of exposures) {
        const quote = (leg.id === selected && store ? store : list).get(leg.id)
        const time = Date.parse(quote.asOf ?? '')
        if (quote.delayed || quote.value == null || quote.currency !== leg.currency || !Number.isFinite(time)
            || leg.expires <= now || (quote.displayExpiresAt && Date.parse(quote.displayExpiresAt) <= now)) {
          marks.delete(leg.id)
          continue
        }
        const value = new Money(quote.value)
        let mark = marks.get(leg.id)
        if (!mark || time >= mark.asOf) {
          mark = { first: mark?.first ?? value, current: value, asOf: time }
          marks.set(leg.id, mark)
        }
        if (leg.futuresExitPrice === null && mark.asOf <= evaluated) continue
        const delta = mark.current.minus(leg.futuresExitPrice ?? mark.first).mul(leg.slope)
        total = total.plus(Money.max(delta, leg.proceeds.neg()).mul(leg.fx))
      }
      const amount = total.toFixed()
      setEstimate(previous => previous?.snapshot === baseline && previous.amount === amount ? previous : { snapshot: baseline, amount })
    }
    const stops = [...new Set(exposures.map(leg => leg.id))].map(id =>
      (id === selected && store ? store : list).subscribe(id, refresh))
    const expiries = [...new Set(exposures.map(leg => leg.expires))]
      .filter(time => Number.isFinite(time) && time > Date.now())
      .map(time => setTimeout(refresh, Math.min(time - Date.now(), 2_147_483_647)))
    refresh()
    return () => { stops.forEach(stop => stop()); expiries.forEach(clearTimeout) }
  }, [snapshot, exposures, selected, store, list])
  return snapshot && estimate?.snapshot === snapshot ? estimate.amount : snapshot?.valuation.equityKrw ?? null
}
