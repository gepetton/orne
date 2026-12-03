import { useEffect, useState } from 'react'
import { marketGet } from './http'
import { readHistoryPage } from './history-read'
import type { LiveQuote } from './api'
const macroSeries: Record<string, string> = {
  'us-treasury-2y': 'us-treasury-2y', 'us-treasury-5y': 'us-treasury-5y', 'us-treasury-10y': 'us-treasury-10y', 'us-treasury-30y': 'us-treasury-30y',
  'demo-us-cpi-yoy': 'us-cpi-yoy', 'demo-us-core-cpi-yoy': 'us-core-cpi-yoy', 'demo-us-pce-yoy': 'us-pce-yoy', 'demo-us-core-pce-yoy': 'us-core-pce-yoy',
  'demo-us-unemployment': 'us-unemployment', 'demo-bok-policy': 'kr-base-rate', 'demo-us-effr': 'us-effr', 'demo-us-sofr': 'us-sofr',
}
const fxSeries: Record<string, string> = { 'demo-usd-krw': 'usd-krw', 'demo-jpy-krw': 'jpy100-krw', 'demo-eur-krw': 'eur-krw', 'demo-cny-krw': 'cny-krw' }
export function observationBinding(id: string) {
  if (macroSeries[id]) return { type: 'macro' as const, id: macroSeries[id] }
  if (fxSeries[id]) return { type: 'fx' as const, id: fxSeries[id] }
  return null
}
export type Observation = { periodStart: string; periodEnd?: string; sourcePeriod?: string; value: string | null; valueStatus: string; publishedAt: string | null; retrievedAt?: string; status?: string }
type Source = { attribution: string; sourceUrl: string; sourceNotices: string[]; status: string; reasons: string[]; calculationNotice?: string | null }
type MacroSnapshot = Source & { seriesId: string; frequency: string; unit: string; transformation: string; latest: Observation | null; previous: Observation | null; absoluteChange: string | null; basisPointChange: string | null; percentChange: string | null; changeNotice: string; changeStatus: string }
type FxSnapshot = Source & { id: string; baseCurrency: string; quoteCurrency: string; baseAmount: number; unit: string; latest: Observation | null; previous: Observation | null; absoluteChange: string | null; percentChange: string | null }
export type ObservationQuote = LiveQuote & { observation?: Observation | null; previous?: Observation | null; frequency?: string }
const readable = (source: Source, observation: Observation | null) => source.status !== 'unavailable' && observation?.valueStatus !== 'missing' ? observation?.value ?? null : null
export async function readObservationQuote(id: string, signal: AbortSignal): Promise<ObservationQuote> {
  const binding = observationBinding(id)
  if (!binding) throw new Error('OBSERVATION_SERIES_NOT_FOUND')
  if (binding.type === 'fx') {
    const reply = await marketGet<{ items: FxSnapshot[] }>('/fx/reference-rates', signal)
    const item = reply.items.find(row => row.id === binding.id)
    if (!item) throw new Error('FX_SERIES_NOT_FOUND')
    return { value: readable(item, item.latest), absolute: item.absoluteChange, percent: item.percentChange, currency: `${item.quoteCurrency}/${item.baseAmount === 1 ? '' : item.baseAmount}${item.baseCurrency}`, status: item.status, reasons: item.reasons,
      asOf: item.latest?.periodStart ?? null, source: item.attribution, sourceUrl: item.sourceUrl, notices: item.sourceNotices,
      comparison: '이전 관측일 대비', observation: item.latest, previous: item.previous, frequency: 'daily' }
  }
  const data = await marketGet<{ items: MacroSnapshot[] }>(`/macro/snapshot?seriesId=${encodeURIComponent(binding.id)}`, signal)
  const item = data.items.find(row => row.seriesId === binding.id)
  if (!item) throw new Error('MACRO_SERIES_NOT_FOUND')
  const rate = ['kr-base-rate', 'us-effr', 'us-sofr'].includes(binding.id) || binding.id.startsWith('us-treasury-')
  const change = item.changeStatus === 'available' ? rate ? item.basisPointChange : item.absoluteChange : null
  return { value: readable(item, item.latest), absolute: item.absoluteChange, percent: null, currency: item.unit === 'percent' ? binding.id.endsWith('-yoy') ? '% YoY' : '%' : item.unit,
    status: item.status, reasons: item.reasons, asOf: item.latest?.periodStart ?? null, source: item.attribution, sourceUrl: item.sourceUrl,
    notices: [item.attribution, ...item.sourceNotices, item.calculationNotice, item.changeNotice].filter((value): value is string => !!value), comparison: '이전 관측값 대비',
    displayChange: change, changeUnit: rate ? ' bp' : ' %p', neutral: !rate, observation: item.latest, previous: item.previous, frequency: item.frequency }
}
export type ObservationReply = Source & { items: Observation[]; nextBefore: string | null }
export function useObservations(id: string) {
  const [state, setState] = useState<{ key: string; data?: ObservationReply; error?: string; loading: boolean }>({ key: '', loading: true })
  const [before, setBefore] = useState<{ id: string; date: string | null }>({ id: '', date: null })
  const [retry, setRetry] = useState(0)
  const cursor = before.id === id ? before.date : null
  useEffect(() => {
    const binding = observationBinding(id)
    if (binding?.type !== 'macro') return
    const controller = new AbortController()
    const query = new URLSearchParams({ limit: '200' }); if (cursor) query.set('before', cursor)
    const path = `/macro/series/${binding.id}/observations`
    void readHistoryPage(() => marketGet<ObservationReply>(`${path}?${query}`, controller.signal), controller.signal).then(data => {
      if (controller.signal.aborted) return
      setState(current => {
        const items = cursor && current.key === id ? [...current.data?.items ?? [], ...data.items] : data.items
        const unique = [...new Map(items.map(item => [item.periodStart, item])).values()].sort((a, b) => a.periodStart.localeCompare(b.periodStart))
        return { key: id, data: { ...data, items: data.status === 'unavailable' ? [] : unique }, loading: false }
      })
    }).catch(() => { if (!controller.signal.aborted) setState(current => ({ key: id, data: current.key === id ? current.data : undefined, loading: false, error: '관측 이력을 불러오지 못했습니다.' })) })
    return () => controller.abort()
  }, [id, cursor, retry])
  const current = state.key === id ? state : { loading: true, data: undefined, error: undefined }
  return { ...current,
    more: () => { if (current.data?.nextBefore && !current.loading) { setState(s => ({ ...s, loading: true })); setBefore({ id, date: current.data.nextBefore }) } },
    retry: () => { setState(s => ({ ...s, loading: true, error: undefined })); setRetry(n => n + 1) } }
}
