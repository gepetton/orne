import { liveNumber, marketBinding, unavailableQuote, type LiveQuote } from './api'
import { domesticStockNames, domesticStockViewMaxAgeMs, isTemporaryMarketViewStatus, parseDomesticStockView } from './domestic-stock-view-format'
import { fetchMarketView } from './fetch-market-view'

export function domesticMarketInstrument(id: string) {
  const instrument = marketBinding(id)?.instrumentId
  return instrument && domesticStockNames.has(instrument) ? instrument : null
}
export function domesticPriceAttribution(hyperliquid: boolean, fxSource?: 'open_exchange_rates') {
  const hourly = fxSource === 'open_exchange_rates'
  const provider = hourly ? 'Open Exchange Rates' : 'Exchangerate.dev'
  const contract = hyperliquid ? 'Hyperliquid 선물 호가 중간값 × Binance USDC/USD' : '바이낸스 주식 무기한선물 가격 × 바이낸스 USDT/USD'
  return {
    formula: `${contract} × ${provider} USD/KRW${hourly ? ' (시간당)' : ''}`,
    source: `${hyperliquid ? 'Hyperliquid · ' : ''}Binance · ${provider}${hourly ? ' · 시간당' : ''}`,
    sourceUrl: hourly ? 'https://openexchangerates.org/' : hyperliquid ? 'https://hyperliquid.xyz/' : 'https://exchangerate.dev',
    timeLabel: hourly ? '환율 게시' : '환율 관측',
  }
}
export const marketTimeKst = (time: string) => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(new Date(time)) + ' KST'

type Quotes = Record<string, LiveQuote>
type Listener = (quotes: Quotes) => void
const listeners = new Set<Listener>()
const pollMs = 20_000
let view: ReturnType<typeof parseDomesticStockView> = null
let refreshDelayed = false
let poll: ReturnType<typeof setTimeout> | undefined
let expiry: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

function publish() {
  clearTimeout(expiry)
  const now = Date.now()
  const end = view ? Date.parse(view.renderedAt) + domesticStockViewMaxAgeMs : 0
  if (now >= end) view = null
  let nextExpiry = end
  const quotes: Quotes = {}
  for (const id of domesticStockNames.keys()) {
    const row = view?.rows[id]
    const provider = row?.sourceInstrument
    const market = view && row ? {
      fxObservedAt: view.fxObservedAt, closesAt: row.closesAt, baselineKrw: row.baselineKrw, basisFxSource: row.basisFxSource,
      ...(provider ? { sourceInstrument: provider, sampledBars: view.series[provider] ?? [] } : {}),
    } : undefined
    const deadline = row?.expiresAt ? Date.parse(row.expiresAt) : 0
    if (!view || !row || row.state === 'unavailable' || !row.value || deadline <= now) {
      quotes[id] = { ...unavailableQuote('unavailable'), currency: 'KRW', domesticMarket: market }
      continue
    }
    nextExpiry = Math.min(nextExpiry, deadline)
    const delayed = refreshDelayed || row.state === 'delayed'
    const { formula, source, sourceUrl } = domesticPriceAttribution(Boolean(provider))
    const notes = [formula]
    if (row.baselineKrw && row.closesAt) {
      notes.push(`마감 기준: ${marketTimeKst(row.closesAt)} · ${liveNumber(row.baselineKrw, 0)}원`)
      if (row.basisFxSource === 'manual') notes.push('마감 기준가에는 수동 지정 환율을 적용했습니다.')
    }
    quotes[id] = {
      ...unavailableQuote(delayed ? 'delayed' : 'single_market'),
      currency: 'KRW', value: row.value, absolute: row.change, percent: row.percent,
      delayed, asOf: row.stockObservedAt, displayExpiresAt: new Date(Math.min(end, deadline)).toISOString(),
      comparison: '마감 대비', sessionCloseComparison: row.percent !== null,
      source, sourceUrl, notices: notes, comparisonNotices: notes,
      domesticMarket: market,
    }
  }
  for (const notify of listeners) notify(quotes)
  if (view && listeners.size) expiry = setTimeout(publish, nextExpiry - now)
}

async function refresh() {
  if (!listeners.size || document.hidden || request) return
  const controller = new AbortController()
  request = controller
  try {
    const response = await fetchMarketView('/market-view/domestic-stocks', AbortSignal.any([controller.signal, AbortSignal.timeout(4500)]))
    if (isTemporaryMarketViewStatus(response.status)) {
      if (!controller.signal.aborted) refreshDelayed = true
    } else {
      const html = response.status === 200 && response.headers.get('content-type')?.startsWith('text/html') ? await response.text() : ''
      if (!controller.signal.aborted) {
        view = parseDomesticStockView(html, Date.now())
        refreshDelayed = false
      }
    }
  } catch {
    if (!controller.signal.aborted) refreshDelayed = true
  } finally {
    if (request === controller) {
      request = undefined
      publish()
      if (!document.hidden && listeners.size) poll = setTimeout(refresh, pollMs)
    }
  }
}

function pause() {
  clearTimeout(poll)
  request?.abort()
  request = undefined
}
function visibility() {
  pause()
  if (!document.hidden) {
    publish()
    void refresh()
  }
}

export function subscribeDomesticStockQuotes(notify: Listener) {
  listeners.add(notify)
  if (view) publish()
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', visibility)
    poll = setTimeout(refresh, 0)
  }
  return () => {
    listeners.delete(notify)
    if (!listeners.size) {
      pause()
      clearTimeout(expiry)
      view = null
      refreshDelayed = false
      document.removeEventListener('visibilitychange', visibility)
    }
  }
}
