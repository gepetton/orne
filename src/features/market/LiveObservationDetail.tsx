import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { MarketDetailBack } from './MarketDetailBack'
import { ChartErrorBoundary } from '../../shared/chart/ChartErrorBoundary'
import { ChartSkeleton } from '../../shared/chart/ChartSkeleton'
import { QuoteSkeleton } from '../../shared/ui/QuoteSkeleton'
import { loadChunk } from '../../lib/lazy-with-reload'
import { lazy, Suspense } from 'react'
import type { DetailAsset } from '../../lib/detail-assets'
import { MarketDataProvider } from '../../lib/market/context'
import { useLiveQuote } from '../../lib/market/state'
import { liveChange, liveNumber } from '../../lib/market/api'
import { useObservations, type ObservationQuote } from '../../lib/market/observations'
import { usePreferences } from '../../lib/preferences-context'
const YieldChart = lazy(() => loadChunk('yield-chart', () => import('../../shared/chart/YieldChart')))
const emptyItems: [] = []
export default function LiveObservationDetail({ asset }: { asset: DetailAsset }) {
  return <MarketDataProvider ids={[asset.id]}><Content asset={asset} /></MarketDataProvider>
}
function Content({ asset }: { asset: DetailAsset }) {
  const { locale } = usePreferences()
  const quote = useLiveQuote(asset.id) as ObservationQuote
  const change = quote.displayChange === undefined ? quote.percent : quote.displayChange
  const name = asset.name[locale]
  return <article className="asset-detail detail-redesign mx-auto max-w-300 p-0" data-market={asset.id}>
    <div className="detail-layout [align-items:start]"><div className="detail-primary min-w-0">
      <div className="detail-identity detail-observation-identity"><MarketDetailBack /><div><h1>{name}</h1><p className="detail-pair text-xs text-muted">{quote.frequency === 'monthly' ? '월별 관측값' : quote.frequency === 'daily' ? '일별 관측값' : '관측값'} · {asset.symbol}</p></div></div>
      <div className="detail-price-row">{quote.value === null ? <QuoteSkeleton status={quote.status} large /> : <><div className="detail-price numerals whitespace-nowrap" data-testid="quote-price">{liveNumber(quote.value)} <small>{quote.currency}</small></div>
        <div className="detail-change-row numerals text-muted"><span data-testid="quote-change">{liveChange(change, quote.changeUnit ?? '%')}</span><span className="detail-change-basis opacity-[.72]">{quote.comparison}</span></div></>}
      </div>
      {quote.observation && <p className="my-2 text-xs text-muted">관측 기간 {quote.observation.periodStart}{quote.observation.periodEnd && quote.observation.periodEnd !== quote.observation.periodStart ? ` ~ ${quote.observation.periodEnd}` : ''}</p>}
      <ChartErrorBoundary><ObservationChart asset={asset} unit={quote.currency || ''} /></ChartErrorBoundary>
      <ErrorBoundary message="이전 관측값을 표시할 수 없습니다."><dl className="ob-card detail-stats"><div><dt>이전 관측값</dt><dd>{liveNumber(quote.previous?.value ?? null)} <small>{quote.currency}</small></dd></div><div><dt>이전 관측일</dt><dd>{quote.previous?.periodStart ?? '—'}</dd></div></dl></ErrorBoundary>
      <ErrorBoundary message="출처와 기준을 표시할 수 없습니다."><ObservationSources quote={quote} /></ErrorBoundary>
    </div></div>
  </article>
}

function ObservationSources({ quote }: { quote: ObservationQuote }) {
  return <section className="ob-card mt-4"><h2 className="mb-2 text-sm font-semibold">출처와 기준</h2>{quote.sourceUrl && <a className="text-xs underline" href={quote.sourceUrl} target="_blank" rel="noopener noreferrer">{quote.source}</a>}
        {quote.notices.map(notice => <p className="feature-footnote" key={notice}>{notice}</p>)}
        {quote.observation?.retrievedAt && <p className="feature-footnote">수집 시각 {new Date(quote.observation.retrievedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} KST</p>}
        <p className="feature-footnote">관측일과 발표 시각은 다릅니다. 차트는 API의 최근 2년 조회 범위에서 저장된 관측값을 제공합니다. 일중 분봉·거래량은 제공하지 않습니다.</p>
  </section>
}

function ObservationChart({ asset, unit }: { asset: DetailAsset; unit: string }) {
  const history = useObservations(asset.id)
  return <Suspense fallback={<ChartSkeleton />}><YieldChart asset={asset} live={{ items: history.data?.items ?? emptyItems, unit, loading: history.loading, error: history.error, nextBefore: history.data?.nextBefore ?? null, more: history.more, retry: history.retry }} /></Suspense>
}
