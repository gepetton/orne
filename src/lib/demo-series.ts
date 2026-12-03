import historyFixture from '../data/history.json' with { type: 'json' }
import type { AssetPeriod, DetailAsset } from './detail-assets'
import type { Period, Point } from './market-data'

const history: Record<string, { intraday: Point[]; daily: Point[] }> = historyFixture.series

export function seriesFor(marketId: string, period: Period): Point[] {
  const source = history[marketId]
  if (!source) return []
  const points = period === '1H' || period === '24H' ? source.intraday : source.daily
  const duration = { '1H': 3600000, '24H': 86400000, '1W': 7 * 86400000, '1M': 30 * 86400000, '1Y': 365 * 86400000 }[period]
  const last = points.at(-1)
  if (!last) return []
  const cutoff = Date.parse(last.time) - duration
  return points.filter(point => Date.parse(point.time) >= cutoff)
}

export function assetSeries(asset: DetailAsset, period: AssetPeriod = '24H'): { value: string; time?: string }[] {
  if (asset.market) {
    const points = seriesFor(asset.id, period === '1D' || period === 'sample' ? '24H' : period === '3M' || period === '6M' || period === 'ALL' ? '1Y' : period)
    if (period !== '3M' && period !== '6M') return points
    const last = points.at(-1)
    if (!last) return []
    const cutoff = Date.parse(last.time) - (period === '3M' ? 90 : 180) * 86400000
    return points.filter(point => Date.parse(point.time) >= cutoff)
  }
  const history = asset.index?.history ?? asset.overview?.history ?? asset.macro?.history ?? []
  if (period === 'sample' || period === '24H' || period === '1H') return history.map(value => ({ value: String(value) }))

  // Fixture-only timeline: the selected range changes the sample window, never an actual observation date.
  const release = !!asset.macro && asset.changeUnit !== 'bp'
  const count = release ? { '1D': 3, '1W': 3, '1M': 3, '3M': 3, '6M': 6, '1Y': history.length, 'ALL': history.length }[period] : { '1D': 6, '1W': 8, '1M': 10, '3M': 11, '6M': history.length, '1Y': history.length, 'ALL': history.length }[period]
  const duration = { '1D': 1, '1W': 7, '1M': 30, '3M': 90, '6M': 180, '1Y': 365, 'ALL': 365 }[period] * 86400000
  const values = history.slice(-Math.min(history.length, count))
  const end = Date.parse('2026-09-12T21:42:08Z')
  return values.map((value, index) => ({
    value: String(value),
    time: new Date(end - duration + duration * index / Math.max(values.length - 1, 1)).toISOString(),
  }))
}
