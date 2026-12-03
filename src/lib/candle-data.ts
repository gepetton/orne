import type { DetailAsset } from './detail-assets'

export const upColor = '#f04452'
export const downColor = '#3182f6'

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume?: number }
export type CandleInterval = '1m' | '3m' | '5m' | '10m' | '15m' | '30m' | '60m' | '120m' | '240m' | '1d' | '1w' | '1M' | '1y'
export function hasCandles(asset: DetailAsset) {
  return !!asset.market || (!!asset.overview && asset.overview.kind !== 'yield') || !!asset.index && ['marketIndex', 'currenciesFx'].includes(asset.category)
}
function candleStart(seconds: number, interval: CandleInterval) {
  if (interval === '1M' || interval === '1y') {
    const date = new Date(seconds * 1000)
    return Date.UTC(date.getUTCFullYear(), interval === '1y' ? 0 : date.getUTCMonth(), 1) / 1000
  }
  if (interval === '1w') return Math.floor((seconds + 3 * 86400) / 604800) * 604800 - 3 * 86400
  const span = interval.endsWith('m') ? Number.parseInt(interval) * 60 : 86400
  return Math.floor(seconds / span) * span
}

export function candlePriceLineColor(price: number | null, asOf: string | null, interval: CandleInterval, latest: Candle | undefined, neutral: string) {
  if (price === null || !latest || !asOf || candleStart(Date.parse(asOf) / 1000, interval) !== latest.time) return neutral
  return price > latest.open ? upColor : price < latest.open ? downColor : neutral
}

export function aggregateCandles(bars: Candle[], interval: CandleInterval): Candle[] {
  const result: Candle[] = []
  for (const bar of bars) {
    const time = candleStart(bar.time, interval)
    const previous = result.at(-1)
    if (previous?.time === time) {
      previous.high = Math.max(previous.high, bar.high)
      previous.low = Math.min(previous.low, bar.low)
      previous.close = bar.close
      previous.volume = previous.volume === undefined || bar.volume === undefined ? undefined : previous.volume + bar.volume
    } else result.push({ ...bar, time })
  }
  return result
}
// Domestic derived intervals only have confirmed volume when every underlying minute is present.
export function aggregateDomesticMinutes(bars: Candle[], interval: CandleInterval): Candle[] {
  const result = aggregateCandles(bars, interval)
  const minutes = Number.parseInt(interval)
  if (!interval.endsWith('m') || minutes <= 1) return result
  const expected = minutes * 60
  let offset = 0
  for (const bar of result) {
    const start = offset
    let next = bars[offset]
    while (next && next.time < bar.time + expected) next = bars[++offset]
    if (offset - start !== minutes) delete bar.volume
  }
  return result
}
export function movingAverage(bars: Candle[], length: number) {
  if (!Number.isInteger(length) || length < 1) return []
  let sum = 0
  return bars.flatMap((bar, index) => {
    sum += bar.close
    const outgoing = bars[index - length]
    if (outgoing) sum -= outgoing.close
    return index < length - 1 ? [] : [{ time: bar.time, value: sum / length }]
  })
}
