import { contractUnitEquities } from './listed-equities.js'
export const domesticStockStreamPath = '/market-view/domestic-stocks-stream'
export const domesticMinuteHistoryPath = '/market-view/domestic-stock-minute-bars'
export const publicDomesticMinuteHistoryPath = '/api/v1/market-display/hyperliquid-krw/minute-bars'
export const domesticKrwStreamPath = '/market-view/domestic-krw-stream'
export const domesticKrwHistoryPath = '/market-view/domestic-krw-minute-bars'
const publicDomesticKrwRoot = '/api/v1/market-display/domestic-krw'
export const publicDomesticKrwStreamPath = publicDomesticKrwRoot + '/stream'
export const publicDomesticKrwHistoryPath = publicDomesticKrwRoot + '/minute-bars'
export const domesticMinutePageSize = 120

export function isTemporaryMarketViewStatus(status: number) {
  return status === 408 || status === 429 || (status >= 500 && status < 600)
}

const hyperliquid = new Map([
  ['binance:SAMSUNGUSDT', 'hyperliquid:xyz:SMSN'],
  ['binance:SKHYNIXUSDT', 'hyperliquid:xyz:SKHX'],
  ['binance:HYUNDAIUSDT', 'hyperliquid:xyz:HYUNDAI'],
])
export const hyperliquidDomesticInstruments = [...hyperliquid.keys()]
export function hyperliquidDomesticSource(instrument: string | null) {
  return instrument === null ? undefined : hyperliquid.get(instrument)
}
export const domesticStockNames = new Map<string, string>([
  ...contractUnitEquities.filter(asset => asset.category === 'koreanStocks').map(asset => [`binance:${asset.symbol}USDT`, asset.name.ko] as const),
  ['binance:SAMSUNGUSDT', '삼성전자'], ['binance:SKHYNIXUSDT', 'SK하이닉스'],
  ['binance:HYUNDAIUSDT', '현대차'], ['binance:NAVERUSDT', '네이버'],
])
export const domesticKrwSources = new Map([...domesticStockNames.keys()].map(instrument => [instrument, hyperliquidDomesticSource(instrument) ?? instrument]))
const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|\+00:00)$/
const decimal = /^-?\d{1,48}(?:\.\d{1,48})?(?:[Ee][+-]?\d{1,2})?$/
export type SampledCandle = { time: number; open: number; high: number; low: number; close: number; volume?: number; approximate?: true }
const domesticSources = new Set(hyperliquid.values())

export function domesticMinuteQuery(params: URLSearchParams, unified = false) {
  const instrument = params.get('instrument'), raw = params.get('before')
  const sources = unified ? [...domesticKrwSources.values()] : [...domesticSources]
  if ([...params].length !== 2 || !instrument || !sources.includes(instrument) || !raw || !/^\d{1,10}$/.test(raw)) return null
  const before = Number(raw)
  return before > 0 && before % 60 === 0 && before * 1000 <= Date.now() ? { instrument, before } : null
}

export function validDomesticStamp(value: unknown): value is string {
  if (typeof value !== 'string' || !timestamp.test(value)) return false
  const instant = Date.parse(value)
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value.slice(0, 10)
}

export function validDomesticNumber(value: unknown, positive = false): value is string {
  return typeof value === 'string' && decimal.test(value) && Number.isFinite(Number(value)) && (!positive || Number(value) > 0)
}

// Volume belongs to the source contract. Match by UTC minute because the series can have gaps.
function minuteVolumes(raw: unknown, limit: number, now: number) {
  const result = new Map<number, number>()
  if (!Array.isArray(raw) || raw.length > limit) return result
  for (const pair of raw) {
    if (!Array.isArray(pair) || pair.length !== 2) return new Map<number, number>()
    const [time, quantity] = pair
    if (!Number.isSafeInteger(time) || time <= 0 || time % 60 || (time + 60) * 1000 > now ||
        typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0 || result.has(time)) {
      return new Map<number, number>()
    }
    result.set(time, quantity)
  }
  return result
}

export function parseMinuteBars(bars: unknown, latestOpen: number, maxBars: number, approximate: unknown = [], volumes?: unknown) {
  if (!Array.isArray(bars) || bars.length > maxBars || !Array.isArray(approximate) || approximate.length > bars.length) return null
  const quantities = minuteVolumes(volumes, bars.length, Date.now())
  const estimated = new Set(approximate)
  if (estimated.size !== approximate.length) return null
  let previous = 0
  const parsed: SampledCandle[] = []
  for (const bar of bars) {
    if (!Array.isArray(bar) || bar.length !== 5 || !bar.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)) return null
    const [time, open, high, low, close] = bar
    if (time % 60 || time <= previous || time * 1000 > latestOpen ||
        low > Math.min(open, close) || high < Math.max(open, close)) return null
    const volume = quantities.get(time)
    parsed.push({ time, open, high, low, close, ...(volume !== undefined && { volume }), ...(estimated.delete(time) && { approximate: true }) })
    previous = time
  }
  return estimated.size ? null : parsed
}

export function parseDomesticStockBars(raw: unknown, latestOpen: number, maxBars: number, approximate?: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (approximate !== undefined && (!approximate || typeof approximate !== 'object' || Array.isArray(approximate)
    || Object.keys(approximate).length !== domesticSources.size)) return null
  const result: Record<string, SampledCandle[]> = {}
  for (const [instrument, bars] of Object.entries(raw)) {
    if (!domesticSources.has(instrument)) return null
    const flags = (approximate as Record<string, unknown> | undefined)?.[instrument]
    if (approximate !== undefined && !Array.isArray(flags)) return null
    const parsed = parseMinuteBars(bars, latestOpen, maxBars, flags)
    if (!parsed) return null
    result[instrument] = parsed
  }
  return Object.keys(result).length === hyperliquid.size ? result : null
}

export function parseDomesticMinutePage(raw: unknown, instrument: string, before: number) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const page = raw as Record<string, unknown>
  if (page.instrument !== instrument || page.currency !== 'KRW' || page.interval !== '1m' || !Array.isArray(page.approximate)) return null
  const bars = parseMinuteBars(page.bars, before * 1000 - 1, domesticMinutePageSize, page.approximate, page.volumes)
  const nextBefore = page.nextBefore
  if (!bars || (nextBefore !== null && (typeof nextBefore !== 'number' || nextBefore !== bars[0]?.time))) return null
  return { bars, nextBefore }
}
