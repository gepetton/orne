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
import { marketPageAssets } from '../../lib/detail-assets'

export function MarketGrid({ markets }: { markets: Pick<Market, 'id' | 'name' | 'symbol'>[] }) {
  const { t, locale } = usePreferences()
  return <MarketDataProvider marketDisplay ids={markets.map(market => market.id)}><div className="market-grid home-asset-grid" data-testid="market-grid">
    {markets.map(market => {
      const asset = marketPageAssets.find(asset => asset.id === market.id)
      if (!asset) return null
      return <ErrorBoundary key={market.id} message={`${market.name[locale]} 시세를 표시할 수 없습니다.`}><article className="ob-card market-card home-asset-card" data-market={market.id}>
        <Link to={`/markets/${market.id}`} className="home-asset-link" aria-label={`${market.name[locale]} · ${t('mobileDetail')}`}>
          <HomeAssetIcon symbol={asset.icon} /><div className="home-asset-identity"><h3 className="market-name">{market.name[locale]}</h3><span className="home-card-ticker">{marketBinding(market.id)?.symbol ?? market.symbol}</span></div>
          <div className="home-asset-quote"><LiveMarketQuote id={market.id} /></div><Icon name="chevron-right" className="home-card-chevron" />
        </Link>
        <SaveButton market={market} />
      </article></ErrorBoundary>
    })}
  </div></MarketDataProvider>
}
export function MacroSnapshot({ full = false }: { full?: boolean }) {
  const { t } = usePreferences()
  return <MarketDataProvider marketDisplay ids={macroIndicators.map(item => item.id)}><section className={`ob-card macro-panel ${full ? 'macro-full' : ''}`} aria-label={t('macroSnapshot')}>
    <div className="section-heading"><h2>{t('macroSnapshot')}</h2></div>
    <div className="macro-grid">{macroIndicators.map(indicator => <ErrorBoundary key={indicator.id} message={`${t(indicator.nameKey as TextKey)} 정보를 표시할 수 없습니다.`}><MacroCard indicator={indicator} /></ErrorBoundary>)}</div>
  </section></MarketDataProvider>
}
function MacroCard({ indicator }: { indicator: typeof macroIndicators[number] }) {
  const { t } = usePreferences()
  const quote = useLiveQuote(indicator.id)
  return <article className="macro-card">
    <Link to={`/markets/${indicator.id}`} className="block" aria-label={`${t(indicator.nameKey as TextKey)} · ${t('mobileDetail')}`}>
      <div className="macro-card-heading flex items-center gap-2"><span className="country-tag">{indicator.country}</span><h3>{t(indicator.nameKey as TextKey)}</h3></div>
      <div className="macro-value-line"><LiveMarketQuote id={indicator.id} /></div>
      <p className="macro-caption">{quote.asOf ? `관측일 ${quote.asOf}` : '현재 제공되는 관측값이 없습니다.'}</p>
    </Link>
    {quote.source && <p className="feature-footnote">{quote.source}</p>}
    <details className="mt-2 text-xs text-muted"><summary>출처와 계산 기준</summary><LiveMarketNotices id={indicator.id} />{quote.sourceUrl && <a className="underline" href={quote.sourceUrl} target="_blank" rel="noopener noreferrer">원자료 보기</a>}</details>
  </article>
}
