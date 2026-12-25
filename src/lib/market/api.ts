import { listedEquities } from './listed-equities'
import { bitgetEquity, bitgetInstrument, bitgetSource, bitgetSourceUrl, isBitgetInstrument } from './bitget-equities'
import { listedMetals } from './listed-metals'
export { marketPriceDecimals } from './listed-metals'
import Decimal from 'decimal.js'
import { formatSignedTradeRate, formatTradeRate } from '../trading-format'
import type { SampledCandle } from './domestic-stock-view-format'
import { marketGet } from './http'
export { marketGet } from './http'
import { observationBinding, readObservationQuote } from './observations'
import { kospiEstimateId, readKospiEstimate } from './kospi-estimate'

export function isSummaryOnlyMarket(id: string) {
  return id === kospiEstimateId || observationBinding(id)?.type === 'fx'
}

const symbols: Record<string, string> = {
  ...Object.fromEntries([...listedEquities, ...listedMetals].map(asset => [asset.id, asset.symbol])),
  'demo-smsn-usdc': 'SAMSUNG', 'demo-sk-hynix': 'SKHYNIX', 'demo-hyundai': 'HYUNDAI', 'demo-naver': 'NAVER',
  'demo-nvda-usdc': 'NVDA', 'demo-aapl-usdc': 'AAPL', 'demo-tsla-usdc': 'TSLA', 'demo-msft-usdc': 'MSFT', 'demo-amzn-usdc': 'AMZN',
  'demo-soxl-usd': 'SOXL', 'demo-koru-usd': 'KORU', 'demo-btc-usdc': 'BTC', 'demo-eth-usdc': 'ETH', 'demo-sol-usdc': 'SOL', 'demo-xrp-usdc': 'XRP',
  'demo-gold-usdc': 'XAU', 'wti-spot': 'CL', 'brent-spot': 'BZ', 'henry-hub-gas': 'NATGAS',
  'openai-pre-ipo': 'OPENAI', 'anthropic-pre-ipo': 'ANT', 'demo-spacex-candidate': 'SPCX',
}
// Display currency follows the asset, while source symbols retain the original contract.
const contractSymbols = new Set([...Object.values(symbols), 'IWM', 'ANTHROPIC'])
const domesticSymbols = new Set(['SAMSUNG', 'SKHYNIX', 'HYUNDAI', 'NAVER', ...listedEquities.filter(asset => asset.category === 'koreanStocks').map(asset => asset.symbol)])
export function marketBinding(id: string) {
  const bitget = bitgetEquity(id)
  if (bitget) return { instrumentId: bitgetInstrument(bitget), symbol: `${bitget.symbol}/USDT`, nativeCurrency: 'USDT', currency: 'KRW' }
  const contract = /^binance:([A-Z0-9]+)USDT$/.exec(id)?.[1]
  const symbol = contract && contractSymbols.has(contract) ? contract : symbols[id]
  if (!symbol) return null
  return { instrumentId: `binance:${symbol}USDT`, symbol: `${symbol}/USDT`, nativeCurrency: 'USDT', currency: domesticSymbols.has(symbol) ? 'KRW' : 'USD' }
}
export type LiveQuote = {
  value: string | null; absolute: string | null; percent: string | null; currency: string
  status: string; reasons: string[]; asOf: string | null; source: string; sourceUrl: string
  domesticMarket?: { fxSource?: 'open_exchange_rates'; fxObservedAt: string | null; closesAt: string | null; baselineKrw: string | null; basisFxSource: 'manual' | 'provider' | null;
    sourceInstrument?: string; sampledBars?: SampledCandle[]; dailyBars?: SampledCandle[]; unifiedStream?: true; lastDisplayOnly?: true }
  /** Set on every server reference row: `null` is the earlier Upbit conversion. Absent when the value is no such row (a failed read, another feed). */
  pricing?: { method: string; fxPublishedAt: string | null; closesAt: string | null; baseline: string | null } | null
  /** The server's last value, or a delayed one past its 300 seconds. Shown until a new row; never an input to an order. */
  lastValue?: true
  /** A domestic stock drawn from the reference feed, like an overseas one, instead of its own display feed. */
  referenceFeed?: true
  receivedAt?: string | null
  streamPublishedAt?: number
  delayed?: boolean; displayExpiresAt?: string;
  comparisonIdentity?: string; comparisonTimeZone?: string; comparisonDay?: string; displayComparisonProvided?: boolean;
  sessionCloseComparison?: boolean;
  comparisonUnavailable?: string; comparisonNotices?: string[]; notices: string[]; comparison: string; symbol?: string; displayChange?: string | null; changeUnit?: string; neutral?: boolean
}
export const unavailableQuote = (status = 'loading'): LiveQuote => ({ value: null, absolute: null, percent: null, currency: '', status, reasons: [], asOf: null, source: '', sourceUrl: '', notices: [], comparison: '' })
export type ReferenceChange = { absolute: string; percent: string; baselineValue?: string; sessionDate?: string; closesAt?: string; comparison?: string; currentAsOf?: string }
export type ReferenceBasis = { kind: string; market?: string; timeZone?: string; sessionDate?: string | null; closesAt?: string | null; reason?: string | null; captureMethod?: 'observed_book_midpoint' | 'historical_trade_close'; recoveredAt?: string | null }
export type DelayedReferenceDisplay = { state: string; value: string; currency: string; asOf: string; expiresAt: string; usage: string; unit?: string; routeId?: string; methodVersion?: string; change?: ReferenceChange | null; changeBasis?: ReferenceBasis | null }
export type ReferencePricing = { method: string; fxSource?: string; fxPublishedAt: string | null; fxExpiresAt?: string | null }
export type LastReferenceDisplay = { value: string; currency: string; asOf: string; fxPublishedAt: string | null; usage: string; change: ReferenceChange | null; changeBasis: ReferenceBasis | null }
export type ReferenceResponse = { pricing?: ReferencePricing | null; lastDisplay?: LastReferenceDisplay | null; change?: ReferenceChange | null; changeBasis?: ReferenceBasis; display?: DelayedReferenceDisplay | null; value: string | null; currency: string; status: string; reasons: string[]; asOf: string | null }
export function comparisonDay(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now())
}
export const oxrPricingMethod = 'usdt_usd_oxr_v1'
const delayedLifetimeMs = 300_000
/** A delayed value nobody has renewed for 300 seconds is the last value. Only rows with `pricing` have that state. */
export const pastDelay = (quote: LiveQuote) => !!quote.pricing && !!quote.delayed && !quote.lastValue && quote.asOf !== null && Date.now() - Date.parse(quote.asOf) >= delayedLifetimeMs
/** The server could not read the row: no value, no `pricing` and this one reason. */
const unanswered = (quote: LiveQuote) => quote.pricing === null && quote.status === 'unavailable'
  && quote.reasons.length === 1 && quote.reasons[0] === 'CONVERSION_ROUTE_UNAVAILABLE'
/** Only a server row withdraws a price that carries `pricing`; a failed read, here or on the server, leaves it on screen as delayed. */
export function keptOnFailure(last: LiveQuote | undefined, next: LiveQuote): LiveQuote {
  if (!last?.pricing || last.value === null || next.value !== null || (next.pricing !== undefined && !unanswered(next))) return next
  const kept: LiveQuote = { ...last, status: 'delayed', delayed: true, displayExpiresAt: undefined }
  return pastDelay(kept) ? { ...kept, lastValue: true } : kept
}
export function referenceQuote(binding: NonNullable<ReturnType<typeof marketBinding>>, data: ReferenceResponse): LiveQuote {
  if (data.currency !== binding.currency) return { ...unavailableQuote('unavailable'), currency: binding.currency, reasons: ['DISPLAY_CURRENCY_MISMATCH'] }
  const d = data.display, pricing = data.pricing ?? null, l = pricing ? data.lastDisplay : null
  const validNumber = (value: unknown) => typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) && new Decimal(value).isFinite()
  if ((data.value !== null && (!validNumber(data.value) || !new Decimal(data.value).gt(0) || !data.asOf || !Number.isFinite(Date.parse(data.asOf))))
    || (data.change && (!validNumber(data.change.absolute) || !validNumber(data.change.percent)))
    || (d && (d.currency !== binding.currency || !validNumber(d.value) || !new Decimal(d.value).gt(0)
      || d.state !== 'delayed' || d.usage !== 'display_only' || !Number.isFinite(Date.parse(d.asOf))
      || Date.parse(d.expiresAt) !== Date.parse(d.asOf) + 300000 || Date.parse(d.asOf) > Date.now()))
    || (l && (l.currency !== binding.currency || l.usage !== 'display_only' || !validNumber(l.value) || !new Decimal(l.value).gt(0) || !Number.isFinite(Date.parse(l.asOf))
      || (l.change && (!validNumber(l.change.absolute) || !validNumber(l.change.percent)))))) {
    return { ...unavailableQuote('error'), reasons: ['INVALID_REFERENCE_RESPONSE'] }
  }
  const delayed = data.value === null && (pricing || (data.status === 'unavailable' && data.reasons.length > 0
    && data.reasons.every(r => ['INPUT_TIME_SKEW', 'STALE_INPUT', 'AGING_INPUT'].includes(r))))
    && d?.state === 'delayed' && d.usage === 'display_only' && d.currency === binding.currency
    && typeof d.value === 'string' && /^\d+(\.\d+)?$/.test(d.value) && new Decimal(d.value).gt(0)
    && Date.parse(d.asOf) <= Date.now() && Date.parse(d.expiresAt) === Date.parse(d.asOf) + delayedLifetimeMs && (pricing || Date.parse(d.expiresAt) > Date.now())
  const last = data.value === null && !d ? l : null
  const basis = last ? last.changeBasis : delayed ? d.changeBasis ?? data.changeBasis : data.changeBasis
  const afterMarket = basis?.kind === 'after_market_close_estimate'
  const sessionClose = basis?.kind === 'regular_session_close_estimate' || afterMarket
  const utcDay = basis?.kind === 'utc_day_estimate'
  const afterMarketCloseAt = afterMarket && basis.timeZone === 'Asia/Seoul' && basis.closesAt
    ? Date.parse(basis.closesAt) : NaN
  const matchesAfterMarket = (change: ReferenceChange | null | undefined, asOf: string | null) =>
    !afterMarket || (!!change && !!asOf && !basis.reason && binding.currency === 'KRW'
      && Date.parse(asOf) >= afterMarketCloseAt && change.currentAsOf === asOf
      && change.comparison === basis.kind && change.closesAt === basis.closesAt
      && !!basis.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(basis.sessionDate) && change.sessionDate === basis.sessionDate)
  const displayComparisonProvided = !!delayed && (d.change !== undefined || d.changeBasis !== undefined)
  const dc = delayed ? d.change : null
  const validDisplayChange = !!(delayed && dc && d.changeBasis && !d.changeBasis.reason && (sessionClose || utcDay)
    && d.unit === 'quoted_contract_unit' && typeof d.routeId === 'string' && d.routeId.length > 0 && typeof d.methodVersion === 'string' && d.methodVersion.length > 0
    && validNumber(dc.absolute) && validNumber(dc.percent) && dc.baselineValue != null && validNumber(dc.baselineValue) && new Decimal(dc.baselineValue).gt(0)
    && dc.currentAsOf === d.asOf && dc.comparison === basis?.kind
    && dc.sessionDate === basis?.sessionDate && !!dc.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(dc.sessionDate)
    && dc.closesAt === basis?.closesAt && !!dc.closesAt && Number.isFinite(Date.parse(dc.closesAt))
    && matchesAfterMarket(dc, d.asOf))
  const change = last
    ? (basis && !basis.reason && (sessionClose || utcDay) && matchesAfterMarket(last.change, last.asOf) ? last.change : null)
    : delayed
    ? (validDisplayChange ? dc : null)
    : data.value !== null && (sessionClose || utcDay) && matchesAfterMarket(data.change, data.asOf) ? data.change : null
  const sessionDate = basis?.sessionDate
  const comparisonTimeZone = sessionClose ? (binding.currency === 'KRW' ? 'Asia/Seoul' : 'America/New_York') : 'UTC'
  const comparisonIdentity = basis && (sessionClose || utcDay) && (!afterMarket || !!change) && sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(sessionDate)
    ? JSON.stringify([binding.instrumentId, data.currency, basis.kind, sessionDate, basis?.closesAt ?? change?.closesAt ?? null]) : undefined
  const recovered = basis?.captureMethod === 'historical_trade_close'
  const baselineInput = recovered ? '기준 시각 직전 1분봉 종가와 같은 분의 환율 종가로 복원한' : '경계 직전의 정상 호가와 당시 환율로 고정한'
  const closeTime = Number.isFinite(afterMarketCloseAt)
    ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(afterMarketCloseAt) : null
  const comparison = sessionClose ? '마감 대비' : utcDay ? `${sessionDate ?? ''} 오전 9시(KST) 기준 대비`.trim() : '비교 기준 미확보'
  const comparisonNotices = [
    ...(afterMarket && closeTime && sessionDate ? [`${sessionDate} ${closeTime} KST 애프터마켓 마감 기준입니다. ${baselineInput} 오르네 추정가와 비교합니다.`] : []),
    ...(sessionClose && !afterMarket ? [`${comparison}.${sessionDate ? ` 기준 거래일: ${sessionDate}.` : ''} ${baselineInput} 오르네 추정가입니다. 거래일에는 직전 거래일의 정규장 마감을 사용합니다.`] : []),
    ...(utcDay ? [`${comparison}. ${baselineInput} 추정가이며, 최근 24시간 이동 등락률이나 원자재 거래소의 공식 정산가 대비 수치가 아닙니다.`] : []),
    ...(recovered ? ['과거봉 복원 기준: 당시 체결봉 종가를 사용하므로 직접 수집한 호가 중간값과 차이가 있을 수 있습니다. 현재 환율로 과거 기준가를 환산하지 않습니다.'] : []),
  ]
  const oxr = pricing?.method === oxrPricingMethod
  const bitget = isBitgetInstrument(binding.instrumentId)
  const conversionNotice = !pricing ? ['Upbit USDT/KRW 호가로 환산한 계약 단위 참고가격입니다.']
    : oxr ? ['USDT/USD 호가와 Open Exchange Rates 달러 환율로 환산한 계약 단위 참고가격입니다.'] : []
  const quote: LiveQuote = { ...unavailableQuote(data.status), value: last ? last.value : delayed ? d.value : data.value, absolute: change?.absolute ?? null, percent: change?.percent ?? null, currency: data.currency, reasons: data.reasons, asOf: last ? last.asOf : delayed ? d.asOf : data.asOf, symbol: binding.symbol,
      pricing: pricing && { method: pricing.method ?? '', fxPublishedAt: (last ? last.fxPublishedAt : pricing.fxPublishedAt) ?? null, closesAt: change?.closesAt ?? null, baseline: change?.baselineValue ?? null },
      displayComparisonProvided, comparisonIdentity, comparisonTimeZone, comparisonDay: comparisonDay(comparisonTimeZone), sessionCloseComparison: sessionClose,
      ...(delayed ? { delayed: true, displayExpiresAt: d.expiresAt, status: 'delayed' } : {}),
      ...(bitget ? { referenceFeed: true as const } : {}),
      ...(last ? { delayed: true, lastValue: true as const, status: 'delayed' } : {}),
      source: bitget ? `${bitgetSource}${oxr ? ' · Binance USDT/USD · Open Exchange Rates' : ''}` : pricing ? `Binance 선물${oxr ? ' · USDT/USD · Open Exchange Rates' : ''}` : binding.currency === 'KRW' ? 'Binance USD-M Futures · Upbit' : 'Binance USD-M Futures', sourceUrl: bitget ? bitgetSourceUrl : 'https://www.binance.com/en/futures', comparison: (delayed || last) && !change ? '마지막 정상값' : comparison,
      comparisonUnavailable: sessionClose ? (basis?.reason === 'SESSION_CALENDAR_UNAVAILABLE' ? '거래일 달력 확인 필요' : '마감 비교 기준 미확보') : '일일 비교 기준 미확보',
      comparisonNotices,
      notices: [...comparisonNotices, '무기한선물 계약 호가 기반 참고가격이며 실제 주식·현물 가격이 아닙니다.', ...(binding.currency === 'KRW' ? conversionNotice : ['USDT/USD 환율로 환산한 달러 참고가격입니다. 원본 계약의 주문·체결 통화와 표시 통화는 다를 수 있습니다.'])] }
  return pastDelay(quote) ? { ...quote, lastValue: true, displayExpiresAt: undefined } : quote
}
export async function readLiveQuote(id: string, signal: AbortSignal): Promise<LiveQuote> {
  const binding = marketBinding(id)
  if (binding) {
    const data = await marketGet<ReferenceResponse>(`/instruments/${encodeURIComponent(binding.instrumentId)}/reference-price?currency=${binding.currency}`, signal)
    return referenceQuote(binding, data)
  }
  if (id === kospiEstimateId) {
    const data = await readKospiEstimate(signal)
    return { ...unavailableQuote(data.status), value: data.value, percent: data.percent, reasons: data.reasons, currency: 'pt', asOf: data.asOf ?? null, receivedAt: data.receivedAt ?? null, source: data.attribution }
  }
  if (observationBinding(id)) return readObservationQuote(id, signal)
  return unavailableQuote('unavailable')
}
export function liveNumber(value: string | null, decimals = 2) {
  return value === null ? '—' : formatTradeRate(value, decimals)
}
export function liveChange(value: string | null, suffix = '%', decimals = 2) {
  if (value === null) return '—'
  return formatSignedTradeRate(value, decimals) + suffix
}
