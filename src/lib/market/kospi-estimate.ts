import { marketGet } from './http'

export const kospiEstimateId = 'demo-kospi'
const kospiPath = '/indices/kospi-estimate'
const krxAttribution = '한국거래소 통계정보'
const kospiAttribution = `${krxAttribution} · Hyperliquid / trade.xyz`

type KospiEstimate = {
  unit: string
  value: string | null
  status: string
  reasons: string[]
  asOf?: string | null
  receivedAt?: string | null
  estimateCloseChange?: { percent: string; closesAt: string; referenceReceivedAt: string }
  sources?: { attribution: string }[]
}

const isPointValue = (value: unknown): value is string =>
  typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0

export async function readKospiEstimate(signal: AbortSignal) {
  const estimate = await marketGet<KospiEstimate>(kospiPath, signal)
  const value = estimate.unit === 'pt' && isPointValue(estimate.value) ? estimate.value : null
  const change = estimate.estimateCloseChange
  const closeAt = Date.parse(change?.closesAt ?? '')
  const referenceAt = Date.parse(change?.referenceReceivedAt ?? '')
  const currentAt = Date.parse(estimate.asOf ?? estimate.receivedAt ?? '')
  const percent = value !== null && change && ['available', 'degraded'].includes(estimate.status)
    && referenceAt >= closeAt - 60_000 && referenceAt < closeAt && currentAt >= closeAt
    && typeof change.percent === 'string' && /^-?\d+(\.\d{1,2})?$/.test(change.percent)
    && Number.isFinite(Number(change.percent)) ? change.percent : null
  const sources = [...new Set(estimate.sources?.map(source => source.attribution).filter(Boolean))]
  const attribution = [sources.find(source => source === krxAttribution), ...sources.filter(source => source !== krxAttribution)].filter(Boolean).join(' · ')
  return { ...estimate, value, percent, attribution: attribution || kospiAttribution }
}

