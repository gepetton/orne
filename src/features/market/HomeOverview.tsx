import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { listedEquities } from '../../lib/market/listed-equities'
import { useServedEquities, withServed } from '../../lib/market/served-equities'
import { listedMetals } from '../../lib/market/listed-metals'
import { MarketDataProvider } from '../../lib/market/context'
import { HomeUsdKrw } from './HomeUsdKrw'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { LiveMarketQuote } from './LiveMarketQuote'
import './market-overview.css'
import { MarketPromotions } from './MarketPromotions'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { marketPageAssets } from '../../lib/detail-assets'
import { markets } from '../../lib/market-data'
import { usePreferences } from '../../lib/preferences-context'
import { ServedQuote } from './MarketPanels'
import { HomeAssetIcon } from './HomeAssetIcon'
import { MarketBoard } from './MarketBoard'
import { marketPath } from '../../lib/site/page-paths'

const indicatorGroups = [
  { section: 'indices', title: 'majorIndices', ids: [kospiEstimateId] },
  { section: 'rates-commodities', title: 'currenciesFx', ids: ['demo-usd-krw'] },
] as const

const kospiMarketName = { ko: '코스피', en: 'KOSPI' }
function hasMarketIcon(asset: MarketAssetIdentity) {
  return Boolean(asset.category === 'koreanStocks' || asset.category === 'usStocks' || asset.category === 'commodities' || asset.market || asset.overview?.kind === 'stock' || asset.overview?.kind === 'pre-ipo' || asset.overview?.kind === 'oil' || asset.overview?.kind === 'gas')
}

function IndicatorTiles({ ids }: { ids: readonly string[] }) {
  const { locale } = usePreferences()
  return <div className="macro-tile-grid">{ids.map(id => <div key={id} className="macro-tile">
    <span className="macro-tile-identity"><span className="macro-tile-label"><span className="macro-tile-name block">{id === kospiEstimateId ? kospiMarketName[locale] : 'USD/KRW'}</span></span></span>
    {id === kospiEstimateId ? <LiveMarketQuote id={id} compact /> : <HomeUsdKrw />}
  </div>)}</div>
}

function IndicatorSection({ group }: { group: typeof indicatorGroups[number] }) {
  const { t } = usePreferences()
  const headingId = `indicator-heading-${group.section}`
  return <section className="home-expandable-section indicator-section" aria-labelledby={headingId} data-home-section={group.section}>
    <div className="home-section-heading"><h2 id={headingId}>{t(group.title)}</h2></div>
    <div className="home-section-cards"><IndicatorTiles ids={group.ids} /></div>
  </section>
}

const spotlightGroups = [
  { section: 'stocks', title: '주요 종목', assets: [...new Set(['demo-smsn-usdc', 'demo-sk-hynix', 'demo-soxl-usd', 'demo-koru-usd', ...markets.filter(market => ['korea', 'us'].includes(market.category)).map(market => market.id), ...listedEquities.map(asset => asset.id), 'anthropic-pre-ipo', 'openai-pre-ipo', 'demo-spacex-candidate'])] },
  { section: 'oil', title: '원자재', assets: ['wti-spot', 'brent-spot', 'demo-gold-usdc', 'henry-hub-gas', ...listedMetals.map(asset => asset.id)] },
  { section: 'crypto', title: '가상자산', assets: markets.filter(market => market.category === 'crypto').map(market => market.id) },
].map(group => ({ ...group, assets: group.assets.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined) }))

function FeaturedMarketCard({ asset, animatePrice }: { asset: MarketAssetIdentity; animatePrice: boolean }) {
  const { locale } = usePreferences()
  const name = asset.name[locale]
  const preIpo = asset.overview?.kind === 'pre-ipo'
  return <ErrorBoundary message={`${name} 시세를 표시할 수 없습니다.`}>
    <ServedQuote id={asset.id}><Link to={marketPath(asset.id)} aria-label={`${name} 상세 정보`}
      data-market-card={asset.id} data-pre-ipo={preIpo || undefined}
      className="market-featured-item flex min-w-0 cursor-pointer flex-col items-stretch gap-3 rounded-lg text-left lg:gap-2 [@media(max-width:767px)]:relative [@media(max-width:767px)]:gap-[3px]">
      <span className="market-featured-identity flex min-h-8 items-center gap-2.5 lg:min-h-6 [@media(max-width:767px)]:min-h-[22px] [@media(max-width:767px)]:gap-1.5">
        {hasMarketIcon(asset) && <span className="market-featured-logo">
          {preIpo && <span className="market-ipo-label">IPO 예정</span>}
          <HomeAssetIcon symbol={asset.icon} size={32} label={name} />
        </span>}
        <span className="market-featured-label text-[14px] leading-5 font-medium [@media(max-width:767px)]:text-[13px] [@media(max-width:767px)]:leading-[18px]">{name}</span>
      </span>
      <LiveMarketQuote id={asset.id} fitCard animatePrice={animatePrice} />
    </Link></ServedQuote>
  </ErrorBoundary>
}

function MarketSpotlight() {
  const { locale } = usePreferences()
  const { equities } = useServedEquities()
  const spotlight = useRef<HTMLElement>(null)
  const [visibleMotionAssets, setVisibleMotionAssets] = useState<Set<string> | null>(() =>
    window.matchMedia('(max-width: 767px)').matches ? new Set() : null)

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 767px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let observer: IntersectionObserver | undefined
    const syncMotion = () => {
      observer?.disconnect()
      observer = undefined
      setVisibleMotionAssets(mobile.matches ? new Set() : null)
      if (!mobile.matches || reducedMotion.matches || document.hidden) return

      observer = new IntersectionObserver((entries, activeObserver) => {
        if (observer !== activeObserver) return
        setVisibleMotionAssets(current => {
          if (!current) return current
          const visible = new Set(current)
          for (const entry of entries) {
            const id = (entry.target as HTMLElement).dataset.marketCard
            if (!id) continue
            if (entry.isIntersecting) visible.add(id)
            else visible.delete(id)
          }
          return visible
        })
      })
      spotlight.current?.querySelectorAll('[data-market-card]').forEach(card => observer?.observe(card))
    }

    syncMotion()
    mobile.addEventListener('change', syncMotion)
    reducedMotion.addEventListener('change', syncMotion)
    document.addEventListener('visibilitychange', syncMotion)
    return () => {
      observer?.disconnect()
      observer = undefined
      mobile.removeEventListener('change', syncMotion)
      reducedMotion.removeEventListener('change', syncMotion)
      document.removeEventListener('visibilitychange', syncMotion)
    }
  }, [equities])

  return <section ref={spotlight} className="market-spotlight mb-9 lg:mb-0 lg:grid lg:grid-cols-[3fr_2fr] lg:grid-rows-[min-content_1fr] lg:items-start lg:gap-x-7 lg:gap-y-6 [@media(max-width:767px)]:mb-0" aria-label="주요 종목·원자재·가상자산">
    {spotlightGroups.map((group, groupIndex) => <div key={group.title} className="market-spotlight-group lg:min-w-0" data-home-section={group.section}>
      <div className="market-spotlight-heading mb-3 flex items-center justify-between gap-4 lg:flex-wrap [@media(max-width:767px)]:has-[.market-headline-estimates]:gap-1.5">
        <h2 className="shrink-0 text-xl leading-tight font-semibold tracking-tight md:max-lg:text-2xl">{group.title}</h2>
      {groupIndex === 0 && <div className="market-headline-estimates" role="group" aria-label="코스피·환율">
        {[
          { id: kospiEstimateId, label: kospiMarketName[locale] },
          { id: 'demo-usd-krw', label: 'USD/KRW' },
        ].map(item => <div key={item.id} className="market-headline-estimate">
          <span className="market-headline-label">{item.label}</span>
          <ErrorBoundary message={`${item.label} 정보를 표시할 수 없습니다.`}>{item.id === 'demo-usd-krw' ? <HomeUsdKrw /> : <LiveMarketQuote id={item.id} summary />}</ErrorBoundary>
        </div>)}
      </div>}
      </div>
      <div className={`market-featured-strip grid gap-4 lg:gap-2.5 [@media(max-width:767px)]:gap-2 ${group.section === 'stocks' ? 'grid-cols-4 lg:grid-cols-3 [@media(max-width:767px)]:grid-cols-2' : 'grid-cols-2'}`}>
        {withServed(group.assets, equities).map(asset => <FeaturedMarketCard key={asset.id} asset={asset}
          animatePrice={visibleMotionAssets === null || visibleMotionAssets.has(asset.id)} />)}
      </div>
    </div>)}
  </section>
}

const boardWidth = window.matchMedia('(min-width: 1180px)')
function watchBoardWidth(listener: () => void) {
  boardWidth.addEventListener('change', listener)
  return () => boardWidth.removeEventListener('change', listener)
}
/** A wide screen has the board. Narrower ones and phones keep the cards. */
export function HomeOverview() {
  const wide = useSyncExternalStore(watchBoardWidth, () => boardWidth.matches)
  return wide ? <MarketBoard />
    : <MarketDataProvider marketDisplay lazy ids={[...spotlightGroups.flatMap(group => group.assets.map(asset => asset.id)), kospiEstimateId]}><HomeOverviewContent /></MarketDataProvider>
}
function HomeOverviewContent() {
  const { locale, t } = usePreferences()
  return (
    <div className="markets-page home-route home-tabs-page market-redesign min-w-0 [--ob-glass-edge:var(--ob-soft-glass-edge)] [--ob-glass-fill:var(--ob-soft-glass-fill)] [--ob-glass-shadow:var(--ob-soft-glass-shadow)] [--ob-glass-sheen:var(--ob-soft-glass-sheen)]">
      <h1 className="sr-only">마켓</h1>
      <ErrorBoundary message="마켓 소식을 표시할 수 없습니다."><MarketPromotions /></ErrorBoundary>
      <div className="home-market-status flex min-h-11 items-center justify-end gap-2 text-[12px] text-muted">
        <p className="mr-auto min-w-0 py-2 text-xs leading-5">
          <span className="max-[359px]:text-[11px] md:hidden">{t('marketPriceNoticeShort')}</span>
          <span className="hidden md:inline">{t('marketPriceNotice')}</span>
        </p>
      </div>
      <ErrorBoundary message="주요 종목을 표시할 수 없습니다."><MarketSpotlight /></ErrorBoundary>
      <div className="market-bottom-summary">
        <div className="market-index-summary">
          <div className="home-section-heading market-summary-heading"><h2>{locale === 'ko' ? '주요 지수·환율' : 'Indices & FX'}</h2></div>
          <div className="market-summary-columns" aria-hidden="true"><span /><span>{locale === 'ko' ? '현재값' : 'Value'}</span><span>{locale === 'ko' ? '등락률' : 'Change'}</span></div>
          <div className="home-sections home-indicator-sections">
            {indicatorGroups.map(group => <ErrorBoundary key={group.section} message={`${t(group.title)} 정보를 표시할 수 없습니다.`}><IndicatorSection group={group} /></ErrorBoundary>)}
          </div>
        </div>
      </div>
    </div>
  )
}
