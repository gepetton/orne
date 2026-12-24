import { hyperliquidDomesticSource } from './domestic-stock-view-format.js'

export const domesticStockHistoryPath = '/market-view/domestic-stock-history'
export const domesticStockHistoryOhlcPath = '/market-view/domestic-stock-history-ohlc'
export const maxDomesticStockHistoryBytes = 131_072
export const maxDomesticStockHistoryOhlcBytes = 524_288
const method = 'hyperliquid-ecb-daily-v1'
export const domesticDailySeconds = 86_400
const sources = ['SAMSUNG', 'SKHYNIX', 'HYUNDAI'].map(symbol => hyperliquidDomesticSource(`binance:${symbol}USDT`))
// One document holds one source for all three stocks, so a chart never joins bars of two contracts.
const dailySources = new Map([
  ['hyperliquid-krw-daily-ohlc-v2', sources],
  ['binance-krw-daily-ohlc-v1', ['SAMSUNG', 'SKHYNIX', 'HYUNDAI'].map(symbol => `binance:${symbol}USDT`)],
])
export type DomesticHistoryPoint = { time: number; value: number }
type DomesticDailyCandle = { time: number; open: number; high: number; low: number; close: number }

export function parseDomesticStockHistory(source: string, now: number) {
  if (source.length > maxDomesticStockHistoryBytes) return null
  const html = source.trim()
  const match = /^<section data-method="hyperliquid-ecb-daily-v1"><samp data-points="([A-Za-z0-9+/=]+)"><\/samp><\/section>$/.exec(html)
  if (!match?.[1]) return null
  try {
    const data: unknown = JSON.parse(atob(match[1]))
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== sources.length) return null
    const series: Record<string, DomesticHistoryPoint[]> = {}
    for (const [instrument, values] of Object.entries(data)) {
      if (!sources.includes(instrument) || !Array.isArray(values) || values.length < 1 || values.length > 1000) return null
      let prior = 0
      const points: DomesticHistoryPoint[] = []
      for (const entry of values) {
        if (!Array.isArray(entry) || entry.length !== 2) return null
        const [time, value] = entry
        if (!Number.isSafeInteger(time) || time <= prior || time % 86400 !== 43200 || time * 1000 >= now ||
            typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
        points.push({ time, value })
        prior = time
      }
      series[instrument] = points
    }
    return { html, method, series }
  } catch { return null }
}

export function parseDomesticStockHistoryOhlc(source: string, now: number) {
  if (source.length > maxDomesticStockHistoryOhlcBytes) return null
  const html = source.trim()
  const match = /^<section data-method="([a-z0-9-]+)" data-live-from="(\d{4}-\d{2}-\d{2})" data-provisional-day="(\d{4}-\d{2}-\d{2})"><samp data-bars="([A-Za-z0-9+/=]+)"><\/samp><\/section>$/.exec(html)
  if (!match) return null
  const [, dailyMethod, liveFromDate, provisionalDate, encoded] = match
  const expected = dailySources.get(dailyMethod ?? '')
  if (!expected || !liveFromDate || !provisionalDate || !encoded) return null
  const liveFrom = parseUtcDay(liveFromDate)
  const provisionalTime = parseUtcDay(provisionalDate)
  if (liveFrom === null || provisionalTime === null || liveFrom > provisionalTime || provisionalTime * 1000 > now) return null
  try {
    const data: unknown = JSON.parse(atob(encoded))
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== expected.length) return null
    const series: Record<string, DomesticDailyCandle[]> = {}
    for (const [instrument, values] of Object.entries(data)) {
      if (!expected.includes(instrument) || !Array.isArray(values) || values.length < 1 || values.length > 1000) return null
      let prior = 0
      const bars: DomesticDailyCandle[] = []
      for (const entry of values) {
        if (!Array.isArray(entry) || entry.length !== 5) return null
        const [time, open, high, low, close] = entry
        if (!Number.isSafeInteger(time) || time <= prior || time % domesticDailySeconds !== 0 || time > provisionalTime) return null
        if (![open, high, low, close].every(price => typeof price === 'number' && Number.isFinite(price) && price > 0) ||
          high < Math.max(open, close) || low > Math.min(open, close)) return null
        bars.push({ time, open, high, low, close })
        prior = time
      }
      series[instrument] = bars
    }
    return { html, series, liveFrom, provisionalTime }
  } catch { return null }
}

function parseUtcDay(value: string) {
  const millis = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === value ? millis / 1000 : null
}
