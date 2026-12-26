import { marketGet } from './http'
import type { LiveQuote } from './api'
const fxSeries: Record<string, string> = { 'demo-usd-krw': 'usd-krw', 'demo-jpy-krw': 'jpy100-krw', 'demo-eur-krw': 'eur-krw', 'demo-cny-krw': 'cny-krw' }
export function observationBinding(id: string) {
  return fxSeries[id] ? { type: 'fx' as const, id: fxSeries[id] } : null
}
type Observation = { periodStart: string; value: string | null; valueStatus: string }
type FxSnapshot = { id: string; baseCurrency: string; quoteCurrency: string; baseAmount: number; latest: Observation | null; absoluteChange: string | null; percentChange: string | null
  attribution: string; sourceUrl: string; sourceNotices: string[]; status: string; reasons: string[] }
export async function readObservationQuote(id: string, signal: AbortSignal): Promise<LiveQuote> {
  const binding = observationBinding(id)
  if (!binding) throw new Error('OBSERVATION_SERIES_NOT_FOUND')
  const reply = await marketGet<{ items: FxSnapshot[] }>('/fx/reference-rates', signal)
  const item = reply.items.find(row => row.id === binding.id)
  if (!item) throw new Error('FX_SERIES_NOT_FOUND')
  return { value: item.status !== 'unavailable' && item.latest?.valueStatus !== 'missing' ? item.latest?.value ?? null : null,
    absolute: item.absoluteChange, percent: item.percentChange, currency: `${item.quoteCurrency}/${item.baseAmount === 1 ? '' : item.baseAmount}${item.baseCurrency}`, status: item.status, reasons: item.reasons,
    asOf: item.latest?.periodStart ?? null, source: item.attribution, sourceUrl: item.sourceUrl, notices: item.sourceNotices, comparison: '이전 관측일 대비' }
}
