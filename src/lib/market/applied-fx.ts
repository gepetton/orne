import Decimal from 'decimal.js'
import { marketBinding, referenceQuote, type ReferenceResponse } from './api'
import { marketGet } from './http'

const Exact = Decimal.clone({ precision: 80 })
const decimalPrice = /^\d+(\.\d+)?$/

type ReferenceLeg = {
  role: string
  marketId: string
  currency: string
  bid: string
  ask: string
  sourceAt: string | null
}
type DetailedReference = ReferenceResponse & {
  instrumentId: string
  legs?: ReferenceLeg[]
  display?: (NonNullable<ReferenceResponse['display']> & { legs?: ReferenceLeg[] }) | null
}

export type AppliedFxSnapshot = {
  price: string
  asOf: string
  delayed: boolean
  expiresAt: string | null
  rate: string | null
  sourceAt: string | null
}

export async function readAppliedFx(id: string, signal: AbortSignal): Promise<AppliedFxSnapshot | null> {
  const binding = marketBinding(id)
  if (binding?.currency !== 'KRW') return null
  const data = await marketGet<DetailedReference>(
    `/instruments/${encodeURIComponent(binding.instrumentId)}/reference-price?currency=KRW`,
    signal,
  )
  if (data?.instrumentId !== binding.instrumentId || !Array.isArray(data.reasons)) return null
  const quote = referenceQuote(binding, data)
  if (quote.value === null || !quote.asOf) return null
  if (!quote.delayed && (!(data.status === 'single_market' || data.status === 'degraded')
    || data.reasons.some(reason => reason !== 'AGING_INPUT'))) return null

  const snapshot: AppliedFxSnapshot = {
    price: quote.value, asOf: quote.asOf, delayed: !!quote.delayed,
    expiresAt: quote.displayExpiresAt ?? null, rate: null, sourceAt: null,
  }
  const legs = quote.delayed ? data.display?.legs : data.legs
  if (!Array.isArray(legs)) return snapshot
  const rates = legs.filter(leg => leg?.role === 'krw_conversion' && leg.marketId === 'upbit-usdt-krw')
  if (rates.length !== 1) return snapshot
  const leg = rates[0]
  if (!leg || leg.currency !== 'KRW' || typeof leg.sourceAt !== 'string' || !Number.isFinite(Date.parse(leg.sourceAt))
    || typeof leg.bid !== 'string' || !decimalPrice.test(leg.bid)
    || typeof leg.ask !== 'string' || !decimalPrice.test(leg.ask)) return snapshot
  const bid = new Exact(leg.bid)
  const ask = new Exact(leg.ask)
  if (bid.lte(0) || ask.lt(bid)) return snapshot
  return { ...snapshot, rate: bid.plus(ask).div(2).toFixed(), sourceAt: leg.sourceAt }
}
