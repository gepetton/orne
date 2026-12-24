import type { Candle } from '../candle-data'

type CandleSample = Candle & {
  openTime: string
  firstSampleAt?: string
  lastSampleAt?: string
  firstSourceAt?: string
  lastSourceAt?: string
  lastObservedAt?: string
}

export interface CandleReply {
  status: string
  reasons: string[]
  barType: string
  incremental: boolean
  nextBefore: string | null
  /** How the bars were converted, as on the price row; `null` is the earlier Upbit conversion. */
  pricingMethod: string | null
  retention?: { policy: string; days: number | null; retainedFrom: string | null }
  items: CandleSample[]
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined
}

function decimal(value: unknown) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))) return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function candleSample(row: unknown, converted: boolean): CandleSample | null {
  if (!record(row)) return null
  const openTime = timestamp(row.openTime)
  const open = decimal(row.open), high = decimal(row.high), low = decimal(row.low), close = decimal(row.close)
  if (!openTime || open === undefined || high === undefined || low === undefined || close === undefined
    || low <= 0 || low > Math.min(open, close) || high < Math.max(open, close)) return null

  // Converted OHLC carries the original trade quantity in sourceVolume, independently of its prices.
  const rawVolume = converted ? (record(row.sourceVolume) ? row.sourceVolume.quantity : undefined) : row.volume
  const volume = decimal(rawVolume)
  return {
    openTime, time: Date.parse(openTime) / 1000, open, high, low, close,
    ...(volume !== undefined && volume >= 0 ? { volume } : {}),
    firstSampleAt: timestamp(row.firstSampleAt), lastSampleAt: timestamp(row.lastSampleAt),
    firstSourceAt: timestamp(row.firstSourceAt), lastSourceAt: timestamp(row.lastSourceAt),
    lastObservedAt: timestamp(row.lastObservedAt),
  }
}

export function readCandleReply(raw: unknown): CandleReply {
  if (!record(raw) || typeof raw.status !== 'string' || typeof raw.barType !== 'string'
    || !Array.isArray(raw.reasons) || !raw.reasons.every((reason: unknown) => typeof reason === 'string')) {
    throw new Error('INVALID_CANDLE_RESPONSE')
  }
  const blocked = raw.reasons.some(reason => /POLICY|DISABLED/.test(reason))
  const items: CandleSample[] = []
  if (!blocked) {
    if (!Array.isArray(raw.items)) throw new Error('INVALID_CANDLE_ITEMS')
    for (const row of raw.items) {
      const sample = candleSample(row, raw.barType === 'sampled_converted_reference')
      if (sample) items.push(sample)
    }
  }
  const retention = raw.retention
  return {
    status: raw.status, reasons: raw.reasons, barType: raw.barType, incremental: raw.incremental === true,
    pricingMethod: record(raw.pricing) && typeof raw.pricing.method === 'string' ? raw.pricing.method : null,
    nextBefore: blocked ? null : timestamp(raw.nextBefore) ?? null, items,
    retention: record(retention) && retention.policy === 'market-history-v1' ? {
      policy: retention.policy, days: typeof retention.days === 'number' ? retention.days : null,
      retainedFrom: timestamp(retention.retainedFrom) ?? null,
    } : undefined,
  }
}
