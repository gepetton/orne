import type { ReactNode } from 'react'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { MarketDataProvider } from '../../lib/market/context'
import { marketBinding } from '../../lib/market/api'
import { LiveMarketQuote, LiveMarketNotices } from './LiveMarketQuote'
import { Link } from 'react-router-dom'
import { macroIndicators } from '../../lib/market-data'
import type { Market } from '../../lib/market-data'
import { usePreferences } from '../../lib/preferences-context'
import type { TextKey } from '../../lib/preferences-context'
import { Icon, SaveButton } from '../../shared/ui/ui'
import { useLiveQuote } from '../../lib/market/state'
import { HomeAssetIcon } from './HomeAssetIcon'
import { marketAsset } from '../../lib/detail-assets'
import { bitgetEquity } from '../../lib/market/bitget-equities'

export function AssetCardGrid({ children, singleColumn = false, market = false }: { children: ReactNode; singleColumn?: boolean; market?: boolean }) {
  return <div className={`home-asset-grid grid grid-cols-1 gap-2.5 md:gap-3 ${singleColumn ? '' : 'xl:grid-cols-2'} ${market ? 'market-grid' : ''}`} data-testid={market ? 'market-grid' : undefined}>{children}</div>
}

/** A stock the server can add or withdraw reads its own quote, so the list around it keeps the prices it has. */
export function ServedQuote({ id, children }: { id: string; children: ReactNode }) {
  return bitgetEquity(id) ? <MarketDataProvider marketDisplay lazy ids={[id]}>{children}</MarketDataProvider> : children
}

export function MarketGrid({ markets, singleColumn = false }: { singleColumn?: boolean; markets: Pick<Market, 'id' | 'name' | 'symbol'>[] }) {
  const { t, locale } = usePreferences()
  return <MarketDataProvider marketDisplay lazy ids={markets.map(market => market.id).filter(id => !bitgetEquity(id))}><AssetCardGrid market singleColumn={singleColumn}>
    {markets.map(market => {
      const asset = marketAsset(market.id)
      if (!asset) return null
      return <ServedQuote key={market.id} id={market.id}><ErrorBoundary message={`${market.name[locale]} 시세를 표시할 수 없습니다.`}><article className="ob-card market-card home-asset-card relative min-w-0" data-market={market.id}>
        <Link to={`/markets/${market.id}`} className="home-asset-link grid min-w-0 items-center" aria-label={`${market.name[locale]} · ${t('mobileDetail')}`}>
          <HomeAssetIcon symbol={asset.icon} label={market.name[locale]} /><div className="home-asset-identity block min-w-0"><h3 className="market-name">{market.name[locale]}</h3><span className="home-card-ticker block truncate text-[10px] leading-4 tracking-[-.2px] whitespace-nowrap text-muted">{marketBinding(market.id)?.symbol ?? market.symbol}</span></div>
          <div className="home-asset-quote block min-w-0 text-right"><LiveMarketQuote id={market.id} /></div><Icon name="chevron-right" className="home-card-chevron" />
        </Link>
        <SaveButton market={market} />
      </article></ErrorBoundary></ServedQuote>
    })}
  </AssetCardGrid></MarketDataProvider>
}
export function MacroSnapshot({ full = false }: { full?: boolean }) {
  const { t } = usePreferences()
  return <MarketDataProvider marketDisplay ids={macroIndicators.map(item => item.id)}><section className={`ob-card macro-panel ${full ? 'macro-full' : ''}`} aria-label={t('macroSnapshot')}>
    <div className="section-heading items-center"><h2>{t('macroSnapshot')}</h2></div>
    <div className="macro-grid">{macroIndicators.map(indicator => <ErrorBoundary key={indicator.id} message={`${t(indicator.nameKey as TextKey)} 정보를 표시할 수 없습니다.`}><MacroCard indicator={indicator} /></ErrorBoundary>)}</div>
  </section></MarketDataProvider>
}
function MacroCard({ indicator }: { indicator: typeof macroIndicators[number] }) {
  const { t } = usePreferences()
  const quote = useLiveQuote(indicator.id)
  return <article className="macro-card">
    <Link to={`/markets/${indicator.id}`} className="block" aria-label={`${t(indicator.nameKey as TextKey)} · ${t('mobileDetail')}`}>
      <div className="macro-card-heading flex items-center gap-2"><span className="country-tag">{indicator.country}</span><h3>{t(indicator.nameKey as TextKey)}</h3></div>
      {/* Loading shows the skeleton only; a settled missing value shows the message only. */}
      {quote.value === null && quote.status !== 'loading' ? null : <div className="macro-value-line items-center"><LiveMarketQuote id={indicator.id} /></div>}
      {quote.asOf ? <p className="macro-caption">관측일 {quote.asOf}</p> : quote.status === 'loading' ? null : <p className="macro-caption">현재 제공되는 관측값이 없습니다.</p>}
    </Link>
    {quote.source && <p className="feature-footnote">{quote.source}</p>}
    <details className="mt-2 text-xs text-muted"><summary>출처와 계산 기준</summary><LiveMarketNotices id={indicator.id} />{quote.sourceUrl && <a className="underline" href={quote.sourceUrl} target="_blank" rel="noopener noreferrer">원자료 보기</a>}</details>
  </article>
}
