import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { MarketDetailBack } from './MarketDetailBack'
import { domesticMarketInstrument } from '../../lib/market/domestic-stock-quotes'
import { domesticSourceNames, hyperliquidDomesticSource } from '../../lib/market/domestic-stock-view-format'
import { LiveMarketQuote } from './LiveMarketQuote'
import { KrwEquivalent } from './KrwEquivalent'
import { AnimatedMarketPrice } from './AnimatedMarketPrice'
import { currencyLabel } from '../../lib/currency'
import { ChartErrorBoundary } from '../../shared/chart/ChartErrorBoundary'
import { ChartSkeleton } from '../../shared/chart/ChartSkeleton'
import { QuoteSkeleton } from '../../shared/ui/QuoteSkeleton'
import { loadChunk } from '../../lib/lazy-with-reload'
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { aggregateDomesticMinutes, aggregateCandles, type Candle, type CandleInterval } from '../../lib/candle-data'
import { marketBinding, liveChange, marketPriceDecimals, unavailableQuote } from '../../lib/market/api'
import { isBitgetInstrument } from '../../lib/market/bitget-equities'
import { metalContractUnit } from '../../lib/market/listed-metals'
import { MarketDataProvider } from '../../lib/market/context'
import { useLiveQuote } from '../../lib/market/state'
import { useReferenceCandles } from '../../lib/market/reference-candles'
import { readDomesticMinutePage, useDomesticMinuteHistory } from '../../lib/market/domestic-minute-history'
import { readFiveMinuteBars } from '../../lib/market/candles'
import { HomeAssetIcon } from './HomeAssetIcon'
import { AssetNews } from './AssetNews'
import { AssetShareActions } from './AssetShareActions'
import { PriceTime } from './PriceTime'
import { usePreferences } from '../../lib/preferences-context'
import './asset-detail.css'
const CandlestickChart = lazy(() => loadChunk('candlestick-chart', () => import('../../shared/chart/CandlestickChart')))
const DomesticHistoryChart = lazy(() => loadChunk('domestic-history-chart', () => import('./DomesticHistoryChart')))
type ChartAsset = Pick<MarketAssetIdentity, 'id' | 'name' | 'symbol' | 'icon'>
type ViewProps = { asset: ChartAsset; trading?: boolean; news?: boolean; sharedQuote?: boolean; averageEntryPrice?: number; onBack?: () => void }

export default function LiveAssetDetail(props: ViewProps) {
  if (props.sharedQuote) return <Content {...props} />
  return <MarketDataProvider marketDisplay="detail" ids={[props.asset.id]} includeKrw><Content {...props} /></MarketDataProvider>
}
function Content({ asset, trading = false, news = false, averageEntryPrice, onBack }: ViewProps) {
  const liveQuote = useLiveQuote(asset.id)
  const binding = marketBinding(asset.id)
  const { locale, t } = usePreferences()
  const [interval, setInterval] = useState<CandleInterval>('1m')
  const chartCurrency = binding?.currency ?? ''
  const domesticStock = domesticMarketInstrument(asset.id)
  const bitget = isBitgetInstrument(binding?.instrumentId)
  // From the reference feed a domestic stock is read and charted like an overseas one.
  const domesticInstrument = liveQuote.referenceFeed ? null : domesticStock
  const domestic = Boolean(domesticInstrument)
  // Three stocks move from Hyperliquid to Binance while pages stay open: the received row names the source.
  const earlierSource = hyperliquidDomesticSource(domesticInstrument)
  const received = liveQuote.domesticMarket?.sourceInstrument
  const hyperliquid = received && received !== earlierSource ? undefined : earlierSource
  const quote = earlierSource && !received && liveQuote.value !== null
    ? unavailableQuote('unavailable') : liveQuote
  const unified = quote.domesticMarket?.unifiedStream === true
  const source = unified ? received : hyperliquid
  const streamMinute = Boolean(source && interval.endsWith('m'))
  const waitForDomestic = domestic && quote.status === 'loading'
  // Their long bars come from a document of their own, whichever source it holds.
  const longHistorySources = !domesticInstrument || !earlierSource || interval.endsWith('m') ? undefined
    : received ? [received] : domesticSourceNames(domesticInstrument)
  const candles = useReferenceCandles(hyperliquid || longHistorySources || streamMinute || waitForDomestic ? '' : asset.id, interval, chartCurrency, !domestic)
  const sampledBars = quote.domesticMarket?.sampledBars
  const minuteHistory = useDomesticMinuteHistory(source, sampledBars, unified)
  const displayCandles = useMemo(() => aggregateDomesticMinutes(minuteHistory.bars, interval), [minuteHistory.bars, interval])
  const longHistoryBars = useRef<Candle[]>(null)
  const visibleBars = streamMinute ? displayCandles : candles.bars
  function getShareBars(target: CandleInterval, kakao: boolean) {
    if (kakao && target === '5m' && streamMinute && source) {
      const minutes = minuteHistory.bars
      const grouped = aggregateDomesticMinutes(minutes, target)
      const before = minuteHistory.history.nextBefore
      if (grouped.length >= 30 || !before || !minutes.length) return grouped
      return async (signal: AbortSignal) => {
        try {
          const page = await readDomesticMinutePage(source, Number(before), unified, AbortSignal.any([signal, AbortSignal.timeout(6000)]))
          return aggregateDomesticMinutes([...page.bars, ...minutes], target)
        } catch {
          signal.throwIfAborted()
          return grouped
        }
      }
    }
    if (target === interval) return longHistorySources ? longHistoryBars.current ?? [] : visibleBars
    if (interval === '1m') return streamMinute ? aggregateDomesticMinutes(visibleBars, target) : aggregateCandles(visibleBars, target)
    // Other intraday intervals cannot reconstruct the five-minute boundaries.
    const to = new Date().toISOString()
    return (signal: AbortSignal) => readFiveMinuteBars(asset.id, chartCurrency, to, signal)
  }
  const sourceKnown = !earlierSource || Boolean(received)
  const symbol = !sourceKnown ? asset.symbol : hyperliquid ? `${hyperliquid.split(':').at(-1)}/USDC` : binding?.symbol ?? asset.symbol
  const metalUnit = metalContractUnit(asset.id)
  const unitNote = metalUnit && (locale === 'ko' ? ` · ${metalUnit.ko}당 달러` : ` · USD per ${metalUnit.en}`)
  const direction = quote.percent === null ? '' : Number(quote.percent) > 0 ? 'market-up' : Number(quote.percent) < 0 ? 'market-down' : ''
  const decimals = marketPriceDecimals(asset.id, chartCurrency)
  const chartAsset = { ...asset, rate: '1', unit: chartCurrency, currency: chartCurrency, decimals }
  const currentPriceLine = {
    price: quote.value,
    asOf: quote.asOf,
  }
  // One notice row under the current price on every detail screen, with the time of an old price at its right end. Its height leaves room for both to wrap.
  // The trading screens share the row with the order ticket, so they keep the short notice below 1024px.
  const priceNotice = <div className="detail-price-notice flex min-h-11 min-w-0 items-center gap-3 lg:min-h-8">
    <p className="m-0 min-w-0 flex-1 text-[11px] leading-4 text-muted"><span className={trading ? 'lg:hidden' : 'md:hidden'}>{t('marketPriceNoticeShort')}</span><span className={trading ? 'hidden lg:inline' : 'hidden md:inline'}>{t('marketPriceNotice')}</span></p>{quote.value !== null && quote.asOf && <PriceTime asOf={quote.asOf} />}
  </div>
  const chartProps = { asset: chartAsset, instrumentDetail: !trading, averageEntryPrice, currentPriceLine }
  const chart = binding && <ChartErrorBoundary><Suspense fallback={<ChartSkeleton className={trading ? 'h-[350px]' : undefined} />}>
    {longHistorySources
      ? <DomesticHistoryChart {...chartProps} ref={longHistoryBars} sources={longHistorySources}
          interval={interval} onInterval={setInterval} liveDays={quote.domesticMarket?.dailyBars} />
      : <CandlestickChart {...chartProps} live={{
          bars: visibleBars, interval, onInterval: setInterval, loading: streamMinute ? quote.status === 'loading' : candles.loading,
          error: streamMinute ? undefined : candles.error, retry: candles.retry, history: streamMinute ? minuteHistory.history : candles.history,
          retentionLimitHint: streamMinute ? undefined : candles.retentionLimitHint, converted: chartCurrency !== binding.nativeCurrency,
        }} />}
  </Suspense></ChartErrorBoundary>
  // Market detail and the practice/Arena charts share one header; only the market page has back and share.
  // Trading prices settle in won or dollars, so the trading ticker drops the USDT pair.
  const Title = trading ? 'h2' : 'h1'
  const header = <>
    <div className="detail-identity flex items-center">
      {(!trading || onBack) && <MarketDetailBack onBack={onBack} />}
      <div className="detail-asset-logo"><HomeAssetIcon symbol={asset.icon} size={46} label={asset.name[locale]} /></div>
      <div className="min-w-0 flex-1"><Title className={trading ? 'terminal-asset-heading' : undefined}>{asset.name[locale]}</Title><p className="detail-pair text-xs leading-normal text-muted">{!sourceKnown ? '\u00a0' : trading ? symbol.split('/')[0] : symbol}{binding ? '' : ' · 시장 지표'}{unitNote}</p></div>
      {!trading && <ErrorBoundary message="공유 메뉴를 표시할 수 없습니다."><AssetShareActions key={asset.id} shareStoryMarketData={!domesticStock && !bitget} icon={asset.icon} id={asset.id} name={asset.name[locale]} symbol={symbol}
        quote={quote} getBars={getShareBars} interval={interval} /></ErrorBoundary>}
    </div>
    <div className="detail-price-row">
      {trading ? <div className="terminal-current-quote"><LiveMarketQuote id={asset.id} showComparison showKrw /></div> : <div className="detail-price-values">
        {quote.value === null ? <QuoteSkeleton status={quote.status} large /> : <>
        <div className="detail-price numerals whitespace-nowrap" data-testid="quote-price" data-delayed-as-of={quote.delayed ? quote.asOf ?? undefined : undefined}>{quote.currency === 'USD' && <small>$</small>}<AnimatedMarketPrice key={`${asset.id}:${quote.currency}`} value={quote.value} decimals={decimals} />{quote.currency !== 'USD' && <small>{currencyLabel(quote.currency)}</small>}</div>
        {quote.currency === 'USD' && <KrwEquivalent id={asset.id} />}
        {((!domesticStock && !bitget) || quote.percent !== null) && <div className={`detail-change-row numerals ${direction}`}>
          {quote.absolute !== null && <span data-testid="quote-absolute">{liveChange(quote.absolute, '', decimals)}</span>}<span data-testid="quote-change">{quote.percent === null ? '' : `(${liveChange(quote.percent)})`}</span><span className="detail-change-basis">{quote.delayed && quote.percent === null ? '' : quote.percent === null ? (quote.comparisonUnavailable ?? '비교 기준 미확보') : quote.comparison}</span>
        </div>}
        </>}
      </div>}
    </div>
  </>
  if (trading) return <div className="terminal-analysis"><header className="terminal-quote detail-redesign detail-instrument">
    {header}
    {priceNotice}
  </header>{chart}</div>
  return <article className="asset-detail detail-redesign detail-instrument mx-auto max-w-300 p-0" data-market={asset.id} data-currency={quote.currency}>
    <div className="detail-layout [align-items:start]"><div className="detail-primary min-w-0">
      {header}
      {priceNotice}
      {chart}
      {!binding && <div className="feature-empty text-center [background:var(--orne-surface-02)]">차트 연결 준비 중</div>}
      {news && binding && <AssetNews assetId={asset.id} name={asset.name[locale]} ruled />}
    </div></div>
  </article>
}
