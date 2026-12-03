import type { Candle } from './candle-data'
import { movingAverage } from './candle-data'

// Frontend previews calculated from the chart's current OHLC, not provider indicators.
export const chartIndicators = [
  { id: 'sma', label: '이평선', detail: 'SMA · 5 / 20 / 60 / 120', minimum: 5 },
  { id: 'ema', label: 'EMA', detail: '지수이동평균 · 20', minimum: 20 },
  { id: 'bollinger', label: '볼린저밴드', detail: '20 · 표준편차 2', minimum: 20 },
  { id: 'rsi', label: 'RSI', detail: '14 · 기준선 30 / 70', minimum: 15 },
  { id: 'macd', label: 'MACD', detail: '12 / 26 · 시그널 9', minimum: 34 },
] as const
export type ChartIndicator = typeof chartIndicators[number]['id']
export const indicatorStorageKey = 'orne:chart-indicators'

export function readChartIndicators(): ChartIndicator[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(indicatorStorageKey) ?? 'null')
    if (Array.isArray(saved)) return chartIndicators.filter(item => saved.includes(item.id)).map(item => item.id)
  } catch { /* Storage may be unavailable; chart controls remain usable. */ }
  return ['sma']
}

interface Point { time: number; value: number }

// SMA-seeded EMA; no values are emitted before a full initial period exists.
export function exponentialAverage(points: Point[], length: number): Point[] {
  const seedEnd = points[length - 1]
  if (!Number.isInteger(length) || length < 1 || !seedEnd) return []
  let value = points.slice(0, length).reduce((sum, point) => sum + point.value, 0) / length
  const result = [{ time: seedEnd.time, value }]
  const alpha = 2 / (length + 1)
  for (const point of points.slice(length)) {
    value += alpha * (point.value - value)
    result.push({ time: point.time, value })
  }
  return result
}

export function bollingerBands(bars: Candle[], length = 20, deviations = 2) {
  return movingAverage(bars, length).map((point, index) => {
    const variance = bars.slice(index, index + length).reduce((sum, bar) => sum + (bar.close - point.value) ** 2, 0) / length
    const spread = deviations * Math.sqrt(variance)
    return { ...point, upper: point.value + spread, lower: point.value - spread }
  })
}

export function relativeStrength(bars: Candle[], length = 14): Point[] {
  if (!Number.isInteger(length) || length < 1 || bars.length <= length) return []
  let gain = 0
  let loss = 0
  const result: Point[] = []
  for (const [index, bar] of bars.entries()) {
    const prior = bars[index - 1]
    if (!prior) continue
    const change = bar.close - prior.close
    const up = Math.max(0, change)
    const down = Math.max(0, -change)
    if (index <= length) { gain += up / length; loss += down / length }
    else { gain = (gain * (length - 1) + up) / length; loss = (loss * (length - 1) + down) / length }
    if (index >= length) result.push({ time: bar.time, value: loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss) })
  }
  return result
}

export function macdValues(bars: Candle[], fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const close = bars.map(bar => ({ time: bar.time, value: bar.close }))
  const fast = new Map(exponentialAverage(close, fastPeriod).map(point => [point.time, point.value]))
  const difference = (points: Point[], prices: Map<number, number>) => points.flatMap(point => {
    const price = prices.get(point.time)
    return price === undefined ? [] : [{ time: point.time, value: price - point.value }]
  })
  const line = difference(exponentialAverage(close, slowPeriod), fast)
  const signal = exponentialAverage(line, signalPeriod)
  const values = new Map(line.map(point => [point.time, point.value]))
  return { line, signal, histogram: difference(signal, values) }
}
