import { contractUnitEquities } from './listed-equities.js'
export const domesticStockViewPath = '/market-view/domestic-stocks'
export const domesticStockStreamPath = '/market-view/domestic-stocks-stream'
export const domesticMinuteHistoryPath = '/market-view/domestic-stock-minute-bars'
export const publicDomesticMinuteHistoryPath = '/api/v1/market-display/hyperliquid-krw/minute-bars'
export const domesticKrwStreamPath = '/market-view/domestic-krw-stream'
export const domesticKrwHistoryPath = '/market-view/domestic-krw-minute-bars'
const publicDomesticKrwRoot = '/api/v1/market-display/domestic-krw'
export const publicDomesticKrwStreamPath = publicDomesticKrwRoot + '/stream'
export const publicDomesticKrwHistoryPath = publicDomesticKrwRoot + '/minute-bars'
export const domesticMinutePageSize = 120
export const domesticStockViewMaxAgeMs = 60_000
export const maxDomesticStockViewBytes = 49_152

export function isTemporaryMarketViewStatus(status: number) {
  return status === 408 || status === 429 || (status >= 500 && status < 600)
}

const method = 'stock-usdt-usd-market-krw-v1'
const footer = '<footer>Binance · <a href="https://exchangerate.dev">Rates by Exchangerate.dev</a></footer>'
const mixedMethod = 'stock-provider-usd-market-krw-v2'
const mixedFooter = footer.replace('Binance · ', 'Hyperliquid · Binance · ')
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
const fields = new Set(['instrument', 'source', 'stock-observed-at', 'expires-at', 'state', 'closes-at',
  'value', 'baseline-krw', 'change', 'percent', 'basis-fx-source'])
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

export type DomesticStockRow = {
  instrument: string
  sourceInstrument?: string
  state: 'available' | 'delayed' | 'unavailable'
  value: string | null
  stockObservedAt: string | null
  expiresAt: string | null
  closesAt: string | null
  baselineKrw: string | null
  change: string | null
  percent: string | null
  basisFxSource: 'manual' | 'provider' | null
}

function emptyRow(instrument: string): DomesticStockRow {
  return { instrument, state: 'unavailable', value: null, stockObservedAt: null, expiresAt: null,
    closesAt: null, baselineKrw: null, change: null, percent: null, basisFxSource: null }
}

// This deliberately accepts only the private publisher's small markup vocabulary.
function parseRow(line: string, now: number, fxAt: number, mixed: boolean) {
  const parts = /^<p((?: data-[a-z-]+="[^"<>]{1,100}")+)>([^<>]+) <strong>(—|[\d,]+원(?: \(지연\))?)<\/strong>(?: \([+-]\d+\.\d{2}%\))?<\/p>$/.exec(line)
  if (!parts?.[1]) return null
  const attrs = new Map<string, string>()
  for (const [, key, value] of parts[1].matchAll(/ data-([a-z-]+)="([^"]+)"/g)) {
    if (!key || !value || !fields.has(key) || attrs.has(key)) return null
    attrs.set(key, value)
  }
  const instrument = attrs.get('instrument')
  if (!instrument || domesticStockNames.get(instrument) !== parts[2]) return null
  const sourceInstrument = attrs.get('source')
  if (sourceInstrument !== (mixed ? hyperliquidDomesticSource(instrument) : undefined)) return null
  const identity = sourceInstrument ? { sourceInstrument } : {}
  const sourceAttr = sourceInstrument ? ` data-source="${sourceInstrument}"` : ''
  const absent = { row: { ...emptyRow(instrument), ...identity }, html: `<p data-instrument="${instrument}"${sourceAttr} data-state="unavailable">${parts[2]} <strong>—</strong></p>` }
  const state = attrs.get('state')
  if (state === 'unavailable') return attrs.size === (sourceInstrument ? 3 : 2) && parts[3] === '—' ? absent : null
  if (state !== 'available' && state !== 'delayed') return null
  const value = attrs.get('value')
  const stockObservedAt = attrs.get('stock-observed-at')
  const expiresAt = attrs.get('expires-at')
  if (!validDomesticNumber(value, true) || !validDomesticStamp(stockObservedAt) || !validDomesticStamp(expiresAt)) return null
  const observed = Date.parse(stockObservedAt), expiry = Date.parse(expiresAt)
  if (now >= expiry) return absent
  if (observed > now || expiry <= observed || expiry - observed > (state === 'delayed' ? 300_000 : 60_000)) return null
  const closesAt = attrs.get('closes-at') ?? null
  if (closesAt !== null && !validDomesticStamp(closesAt)) return null
  const baselineKrw = attrs.get('baseline-krw'), change = attrs.get('change'), percent = attrs.get('percent')
  const basisFxSource = attrs.get('basis-fx-source')
  if (baselineKrw !== undefined || change !== undefined || percent !== undefined || basisFxSource !== undefined) {
    if (!closesAt || Date.parse(closesAt) > Math.min(fxAt, observed) || !validDomesticNumber(baselineKrw, true) ||
        !validDomesticNumber(change) || !validDomesticNumber(percent) || (basisFxSource !== 'manual' && basisFxSource !== 'provider')) return null
  }
  const row: DomesticStockRow = { instrument, ...identity, state, value, expiresAt, stockObservedAt, closesAt,
    baselineKrw: baselineKrw ?? null, change: change ?? null, percent: percent ?? null, basisFxSource: basisFxSource ?? null }
  return { row, html: line }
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
function parseSeries(encoded: string, rendered: number) {
  try {
    return parseDomesticStockBars(JSON.parse(atob(encoded)), rendered + 60_000, 120)
  } catch { return null }
}

export function parseDomesticStockView(source: string, now: number) {
  if (source.length > maxDomesticStockViewBytes) return null
  const pattern = /^<section data-method="(stock-usdt-usd-market-krw-v1|stock-provider-usd-market-krw-v2)" data-rendered-at="([^"]{20,35})" data-fx-observed-at="([^"]{20,35})">/
  const header = pattern.exec(source.trim())
  if (!header) return null
  const [, version, renderedAt, fxObservedAt] = header
  const mixed = version === mixedMethod
  if (!validDomesticStamp(renderedAt) || !validDomesticStamp(fxObservedAt)) return null
  const rendered = Date.parse(renderedAt), fxAt = Date.parse(fxObservedAt)
  if (rendered > now || now - rendered >= domesticStockViewMaxAgeMs || fxAt > rendered) return null
  const end = (mixed ? mixedFooter : footer) + '</section>'
  const body = source.trim().slice(header[0].length).trim()
  if (!body.endsWith(end)) return null
  const content = body.slice(0, -end.length).trim()
  const chart = mixed ? /<samp data-bars="([A-Za-z0-9+/=]+)"><\/samp>$/.exec(content) : null
  if (mixed && !chart) return null
  const series = chart?.[1] ? parseSeries(chart[1], rendered) : {}
  if (!series) return null
  const lines = (chart ? content.slice(0, chart.index).trim() : content).split(/(?<=<\/p>)\s*(?=<p )/)
  if (lines.length > domesticStockNames.size) return null
  const rows: Record<string, DomesticStockRow> = {}
  const safeLines = []
  for (const line of lines) {
    const entry = parseRow(line, now, fxAt, mixed)
    if (!entry || rows[entry.row.instrument]) return null
    rows[entry.row.instrument] = entry.row
    safeLines.push(entry.html)
  }
  const html = [`<section data-method="${mixed ? mixedMethod : method}" data-rendered-at="${renderedAt}" data-fx-observed-at="${fxObservedAt}">`, ...safeLines, ...(chart ? [chart[0]] : []), end].join('\n')
  return { html, renderedAt, fxObservedAt, rows, series }
}
