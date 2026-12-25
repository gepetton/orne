import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { listedEquities } from '../../lib/market/listed-equities'
import { bitgetEquity } from '../../lib/market/bitget-equities'
import { useServedEquities, withServed } from '../../lib/market/served-equities'
import { listedMetals } from '../../lib/market/listed-metals'
import { MarketDataProvider } from '../../lib/market/context'
import { useHomeFx } from '../../lib/market/home-fx'
import { AnimatedMarketPrice } from './AnimatedMarketPrice'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { isSummaryOnlyMarket } from '../../lib/market/api'
import { LiveMarketQuote } from './LiveMarketQuote'
import './market-overview.css'
import { MarketPromotions } from './MarketPromotions'
import { PriceGuidePopover } from './PriceGuidePopover'
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { indicators, preIpo } from '../../lib/home-overview'
import type { OverviewItem } from '../../lib/home-overview'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { marketPageAssets } from '../../lib/detail-assets'
import { markets } from '../../lib/market-data'
import { usePreferences } from '../../lib/preferences-context'
import { useTouchFeedback } from '../../lib/use-touch-feedback'
import { AssetCardGrid, MarketGrid, ServedQuote } from './MarketPanels'
import { Icon } from '../../shared/ui/ui'
import { HomeAssetIcon } from './HomeAssetIcon'
import { ChatColumn } from '../chat/ChatPlaces'
import { useChatAccess } from '../chat/chat-access'
import { loadChunk } from '../../lib/lazy-with-reload'
import type { TextKey } from '../../lib/preferences-context'

function OverviewCards({ items }: { items: OverviewItem[]; compact?: boolean }) {
  const { locale } = usePreferences()
  return <MarketDataProvider marketDisplay lazy ids={items.map(item => item.id)}><AssetCardGrid>{items.map(item => <Link key={item.id} to={`/markets/${item.id}`} className="ob-card home-asset-card relative min-w-0"><strong>{item.name[locale]}</strong><LiveMarketQuote id={item.id} /></Link>)}</AssetCardGrid></MarketDataProvider>
}

const indicatorGroups = [
  { section: 'indices', title: 'majorIndices', ids: ['demo-sp500', 'demo-nasdaq100', kospiEstimateId, 'demo-russell2000'] },
  { section: 'treasury', title: 'usTreasuryRates', ids: ['us-treasury-2y', 'us-treasury-5y', 'us-treasury-10y', 'us-treasury-30y'] },
  { section: 'overseas', title: 'overseasMarket', ids: [...markets.filter(market => market.category === 'us').map(market => market.id), ...listedEquities.filter(asset => asset.category === 'usStocks').map(asset => asset.id)] },
  { section: 'domestic', title: 'koreanStocks', ids: [...markets.filter(market => market.category === 'korea').map(market => market.id), ...listedEquities.filter(asset => asset.category === 'koreanStocks').map(asset => asset.id)] },
  { section: 'rates-commodities', title: 'currenciesFx', ids: ['demo-usd-krw', 'demo-jpy-krw', 'demo-eur-krw', 'demo-cny-krw'] },
  { section: 'oil', title: 'commodities', ids: ['wti-spot', 'brent-spot', 'demo-gold-usdc', 'henry-hub-gas', ...listedMetals.map(asset => asset.id)] },
  { section: 'monetary-policy', title: 'monetaryPolicy', ids: ['demo-us-effr', 'demo-us-sofr', 'demo-bok-policy'] },
  { section: 'inflation', title: 'inflation', ids: ['demo-us-cpi-yoy', 'demo-us-core-cpi-yoy', 'demo-us-core-pce-yoy', 'demo-us-pce-yoy', 'demo-kr-cpi-yoy'] },
  { section: 'employment', title: 'employment', ids: ['demo-us-unemployment'] },
] as const

const expandedSectionsKey = 'orne:expanded-indicators'
const homePreviewCount = 4
function readExpandedSections(): string[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(expandedSectionsKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string' && (indicatorGroups.some(group => group.section === item) || ['domestic', 'overseas', 'pre-ipo', 'crypto'].includes(item))) : []
  } catch { return [] }
}

const homeSections = ['indicators', 'pre-ipo', 'stocks', 'other-assets', 'market-snapshot', ...indicatorGroups.map(group => group.section)] as const
type HomeSection = typeof homeSections[number]
const sectionTitles: Record<HomeSection, TextKey> = {
  domestic: 'koreanStocks', overseas: 'overseasMarket', indicators: 'keyIndicators', 'pre-ipo': 'preIpo', stocks: 'stocks', 'other-assets': 'globalAssets', 'market-snapshot': 'marketSnapshot',
  oil: 'commodities', treasury: 'usTreasuryRates', indices: 'majorIndices', inflation: 'inflation', employment: 'employment', 'monetary-policy': 'monetaryPolicy', 'rates-commodities': 'currenciesFx',
}

const kospiMarketName = { ko: '코스피', en: 'KOSPI' }
function hasMarketIcon(asset: MarketAssetIdentity) {
  return Boolean(asset.category === 'koreanStocks' || asset.category === 'usStocks' || asset.category === 'commodities' || asset.market || asset.overview?.kind === 'stock' || asset.overview?.kind === 'pre-ipo' || asset.overview?.kind === 'oil' || asset.overview?.kind === 'gas')
}

// `homeRate`: the dollar rate of the home page, whose footer credits it. Other pages show the stored reference rate.
function IndicatorTiles({ assets, inherited = false, homeRate = inherited }: { assets: MarketAssetIdentity[]; inherited?: boolean; homeRate?: boolean }) {
  const { t, locale } = usePreferences()
  const content = <div className="macro-tile-grid">{assets.map(asset => {
    const isKospi = asset.id === kospiEstimateId
    const homeFx = homeRate && asset.id === 'demo-usd-krw'
    const name = homeFx ? 'USD/KRW' : isKospi ? kospiMarketName[locale] : asset.name[locale]
    const quote = <>
      <span className="macro-tile-identity">{hasMarketIcon(asset) && <span className="macro-tile-icon"><HomeAssetIcon symbol={asset.icon} /></span>}<span className="macro-tile-label"><span className="macro-tile-name block">{name}</span>{!isKospi && !homeFx && <span className="macro-tile-ticker">{asset.symbol}</span>}</span></span>
      {homeFx ? <HomeUsdKrw /> : <LiveMarketQuote id={asset.id} compact />}
    </>
    if (isSummaryOnlyMarket(asset.id)) return <div key={asset.id} className="macro-tile">{quote}</div>
    return <ServedQuote key={asset.id} id={asset.id}><Link to={`/markets/${asset.id}`} className="macro-tile" aria-label={`${name} · ${t('mobileDetail')}`}>
      {quote}<Icon name="chevron-right" className="home-card-chevron" />
    </Link></ServedQuote>
  })}</div>
  return inherited ? content : <MarketDataProvider marketDisplay lazy ids={assets.map(asset => asset.id).filter(id => !bitgetEquity(id))}>{content}</MarketDataProvider>
}

function IndicatorSection({ group, expanded, onToggle }: { group: typeof indicatorGroups[number]; expanded: boolean; onToggle: () => void }) {
  const visibleIds = group.section === 'rates-commodities'
    ? ['demo-usd-krw']
    : group.section === 'indices' ? [kospiEstimateId] : group.ids
  const assets = visibleIds.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined)
  const previewCount = ['oil', 'rates-commodities'].includes(group.section) ? assets.length : Math.min(assets.length, homePreviewCount)
  return <ExpandableHomeSection section={group.section} title={group.title} indicator hiddenCount={assets.length - previewCount} expanded={expanded} onToggle={onToggle}
    preview={<IndicatorTiles assets={assets.slice(0, previewCount)} inherited />}
    extra={<IndicatorTiles assets={assets.slice(previewCount)} inherited />} />
}

function ExpandableHomeSection({ section, title, indicator = false, hiddenCount, expanded, onToggle, preview, extra }: {
  section: string; title: TextKey; indicator?: boolean; hiddenCount: number; expanded: boolean; onToggle: () => void; preview: ReactNode; extra: ReactNode
}) {
  const { t } = usePreferences()
  const sectionHeading = useRef<HTMLHeadingElement>(null)
  const panelId = `indicator-extra-${section}`
  const toggleLabel = expanded ? t('collapseIndicators') : t('showMoreIndicators').replace('{count}', String(hiddenCount))
  function handleToggle() {
    if (expanded) {
      sectionHeading.current?.focus({ preventScroll: true })
      sectionHeading.current?.scrollIntoView({ block: 'nearest' })
    }
    onToggle()
  }
  return <section className={`home-expandable-section ${indicator ? 'indicator-section' : 'home-asset-section'}`} aria-labelledby={`indicator-heading-${section}`} data-home-section={section}>
    <div className="home-section-heading">
      <h2 ref={sectionHeading} tabIndex={-1} id={`indicator-heading-${section}`}>{t(title)}</h2>
      {hiddenCount > 0 && <button type="button" className="indicator-toggle indicator-toggle-heading items-center gap-1.5" aria-expanded={expanded} aria-controls={panelId} aria-label={`${t(title)} · ${toggleLabel}`} onClick={handleToggle}>{toggleLabel}<Icon name="chevron-down" /></button>}
    </div>
    <div className="home-section-cards">
      {preview}
      {hiddenCount > 0 && <>
        <div id={panelId} className={`indicator-expansion ${expanded ? 'is-expanded' : ''}`} inert={!expanded} aria-hidden={!expanded}>
          <div className="indicator-expansion-inner min-h-0">{extra}</div>
        </div>
      </>}
    </div>
  </section>
}

const snapshotAssets = ['demo-sp500', 'demo-nasdaq100', 'demo-gold-usdc'].map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined)

function SnapshotCards() { return <IndicatorTiles assets={snapshotAssets} /> }

function SectionContent({ section }: { section: HomeSection }) {
  const { t } = usePreferences()
  const { equities } = useServedEquities(section === 'domestic' || section === 'stocks')
  const group = indicatorGroups.find(item => item.section === section)
  if (group) return <div className="ob-card indicator-section-card"><IndicatorTiles assets={withServed(group.ids.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined), equities)} /></div>
  if (section === 'market-snapshot') return <SnapshotCards />
  if (section === 'indicators') return <OverviewCards items={indicators} compact />
  if (section === 'pre-ipo') return <OverviewCards items={preIpo.filter(item => item.kind === 'pre-ipo')} />
  if (section === 'stocks') return (
    <div className="grid gap-2 xl:grid-cols-2 xl:gap-3">
      <div className="home-stock-group min-w-0" role="group" aria-labelledby="domestic-stocks-label">
        <p id="domestic-stocks-label" className="mb-1 text-[12px] leading-4 font-medium text-muted">{t('domestic')}</p>
        <MarketGrid singleColumn markets={[...markets.filter(market => market.category === 'korea'), ...withServed(listedEquities.filter(asset => asset.category === 'koreanStocks'), equities)]} />
      </div>
      <div className="home-stock-group min-w-0" role="group" aria-labelledby="overseas-stocks-label">
        <p id="overseas-stocks-label" className="mb-1 text-[12px] leading-4 font-medium text-muted">{t('overseas')}</p>
        <MarketGrid singleColumn markets={[...markets.filter(market => market.category === 'us'), ...listedEquities.filter(asset => asset.category === 'usStocks')]} />
      </div>
    </div>
  )
  return <MarketGrid markets={markets.filter(market => !['korea', 'us'].includes(market.category))} />
}

export function MarketCategoryPage() {
  const { section: requestedSection } = useParams()
  const section = homeSections.find(item => item === requestedSection)
  const { t } = usePreferences()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [section])
  if (!section) return <Navigate to="/" replace />
  return (
    <div className="home-route market-category-page min-w-0 [--home-spark-height:32px] [--ob-glass-edge:var(--ob-soft-glass-edge)] [--ob-glass-fill:var(--ob-soft-glass-fill)] [--ob-glass-shadow:var(--ob-soft-glass-shadow)] [--ob-glass-sheen:var(--ob-soft-glass-sheen)]">
      <div className="mb-3 flex min-h-11 items-center gap-2">
        <h1 ref={title} tabIndex={-1} id={`${section}-title`} className="text-[19px] font-bold tracking-[-.5px] focus:outline-none md:text-[21px]">{t(sectionTitles[section])}</h1>

      </div>
      <section aria-labelledby={`${section}-title`} data-home-section={section}>
        <SectionContent section={section} />
        {(section === 'indicators' || section === 'treasury') && <Link to="/macro" className="ob-button mt-3">{t('inflationAndRates')}<Icon name="arrow-up-right" /></Link>}
      </section>
    </div>
  )
}

const spotlightGroups = [
  { section: 'stocks', title: '주요 종목', assets: [...new Set(['demo-smsn-usdc', 'demo-sk-hynix', 'demo-soxl-usd', 'demo-koru-usd', ...markets.filter(market => ['korea', 'us'].includes(market.category)).map(market => market.id), ...listedEquities.map(asset => asset.id), 'anthropic-pre-ipo', 'openai-pre-ipo', 'demo-spacex-candidate'])] },
  { section: 'oil', title: '원자재', assets: indicatorGroups.find(group => group.section === 'oil')?.ids ?? [] },
  { section: 'crypto', title: '가상자산', assets: markets.filter(market => market.category === 'crypto').map(market => market.id) },
].map(group => ({ ...group, assets: group.assets.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined) }))

const homeFxObservedFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// The headline and the indicator tile read one shared store, so both show the same
// rate, comparison and source time.
function HomeUsdKrw() {
  const { value, observedAt, change } = useHomeFx()
  const direction = change?.percent.startsWith('+') ? 'market-up' : change?.percent.startsWith('-') ? 'market-down' : ''
  const observed = observedAt ? `${homeFxObservedFormat.format(new Date(observedAt))} KST 관측` : ''
  return <span className="market-headline-quote" data-home-fx="" data-live-quote="demo-usd-krw" data-observed-at={observedAt ?? undefined}>
    <span className="market-headline-value numerals">{value === null ? '—' : <AnimatedMarketPrice value={String(value)} decimals={2} list />}</span>
    {change && <span data-home-fx-change="" data-baseline-date={change.baselineDate} className={`market-featured-change numerals ${direction}`}
      title={`${change.baselineDate} 뉴욕 17:00 마감 대비${observed ? ` · ${observed}` : ''}`}>
      {change.amount && <span data-home-fx-amount="">{change.amount} </span>}{change.percent}
    </span>}
  </span>
}

function FeaturedMarketCard({ asset, animatePrice }: { asset: MarketAssetIdentity; animatePrice: boolean }) {
  const { locale } = usePreferences()
  const name = asset.name[locale]
  const preIpo = asset.overview?.kind === 'pre-ipo'
  return <ErrorBoundary message={`${name} 시세를 표시할 수 없습니다.`}>
    <ServedQuote id={asset.id}><Link to={`/markets/${asset.id}`} aria-label={`${name} 상세 정보`}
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

/** `beside`: the market and the chat share the page. `sides`: the chat stands in the right margin, the indices and rates in the left one. */
type ChatLayout = 'beside' | 'sides'

// Of the indices only the KOSPI estimate has a value to show.
const indexLists = [{ section: 'indices', ids: [kospiEstimateId] }, { section: 'rates-commodities', ids: ['demo-usd-krw', 'demo-jpy-krw', 'demo-eur-krw', 'demo-cny-krw'] }]
  .map(list => ({ section: list.section, assets: list.ids.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined) }))
function IndexLists() {
  const { locale } = usePreferences()
  const titles: Record<string, string> = locale === 'ko' ? { indices: '주요 지수', 'rates-commodities': '환율' } : { indices: 'Indices', 'rates-commodities': 'FX' }
  return <div className="market-side-lists">{indexLists.map(list => <section key={list.section} data-home-section={list.section}>
    <h2>{titles[list.section]}</h2>
    <ErrorBoundary message={`${titles[list.section]} 정보를 표시할 수 없습니다.`}><IndicatorTiles assets={list.assets} homeRate /></ErrorBoundary>
  </section>)}</div>
}

function MarketSpotlight({ layout }: { layout: ChatLayout | null }) {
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
  }, [equities, layout])

  return <section ref={spotlight} className={`market-spotlight mb-9 lg:mb-0 lg:grid ${layout ? 'lg:grid-cols-2' : 'lg:grid-cols-[3fr_2fr]'} lg:grid-rows-[min-content_1fr] lg:items-start lg:gap-x-7 lg:gap-y-6 [@media(max-width:767px)]:mb-0`} aria-label="주요 종목·원자재·가상자산">
    {spotlightGroups.map((group, groupIndex) => <div key={group.title} className="market-spotlight-group lg:min-w-0" data-home-section={group.section}>
      <div className="market-spotlight-heading mb-3 flex items-center justify-between gap-4 lg:flex-wrap [@media(max-width:767px)]:has-[.market-headline-estimates]:gap-1.5">
        <h2 className="shrink-0 text-xl leading-tight font-semibold tracking-tight md:max-lg:text-2xl">{group.title}</h2>
      {groupIndex === 0 && layout !== 'sides' && <div className="market-headline-estimates" role="group" aria-label="코스피·환율">
        {[
          { id: kospiEstimateId, label: kospiMarketName[locale] },
          { id: 'demo-usd-krw', label: 'USD/KRW' },
        ].map(item => <div key={item.id} className="market-headline-estimate">
          <span className="market-headline-label">{item.label}</span>
          <ErrorBoundary message={`${item.label} 정보를 표시할 수 없습니다.`}>{item.id === 'demo-usd-krw' ? <HomeUsdKrw /> : <LiveMarketQuote id={item.id} summary />}</ErrorBoundary>
        </div>)}
      </div>}
      </div>
      <div className={`market-featured-strip grid gap-4 lg:gap-2.5 [@media(max-width:767px)]:gap-2 ${group.section === 'stocks' ? `grid-cols-4 ${layout ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} [@media(max-width:767px)]:grid-cols-2` : 'grid-cols-2'}`}>
        {withServed(group.assets, equities).map(asset => <FeaturedMarketCard key={asset.id} asset={asset}
          animatePrice={visibleMotionAssets === null || visibleMotionAssets.has(asset.id)} />)}
      </div>
    </div>)}
  </section>
}

const LiveChatRoom = lazy(() => loadChunk('chat', () => import('../chat/LiveChatRoom')).then(module => ({ default: module.LiveChatRoom })))
// The development server can show the column before the server opens it: ?chat=b, until ?chat=off.
const ChatExample = import.meta.env.DEV ? lazy(() => import('../chat/ChatExample')) : null
const chatExampleKey = 'orne:dev-chat'
function useChatExample() {
  const { search } = useLocation()
  if (!ChatExample) return false
  const asked = new URLSearchParams(search).get('chat')
  try {
    if (asked) sessionStorage.setItem(chatExampleKey, asked)
    return sessionStorage.getItem(chatExampleKey) === 'b'
  } catch { return asked === 'b' }
}
// The narrowest pages for four cards and the chat, and for a margin on either side.
const besideWidth = '(min-width: 1180px)', sidesWidth = '(min-width: 1400px)'
function watchWidth(listener: () => void) {
  const widths = [besideWidth, sidesWidth].map(width => window.matchMedia(width))
  for (const width of widths) width.addEventListener('change', listener)
  return () => { for (const width of widths) width.removeEventListener('change', listener) }
}
function useChatLayout(): ChatLayout | null {
  return useSyncExternalStore(watchWidth, () => window.matchMedia(sidesWidth).matches ? 'sides' : window.matchMedia(besideWidth).matches ? 'beside' : null)
}

export function HomeOverview() {
  return <MarketDataProvider marketDisplay lazy ids={[...spotlightGroups.flatMap(group => group.assets.map(asset => asset.id)), kospiEstimateId]}><HomeOverviewContent /></MarketDataProvider>
}
function HomeOverviewContent() {
  const { locale, t } = usePreferences()
  const touchFeedbackRef = useTouchFeedback()
  const room = useChatLayout()
  const example = useChatExample()
  const chatOpen = useChatAccess(room !== null && !example).open
  const chat = example || chatOpen ? room : null
  const [expandedSections, setExpandedSections] = useState(readExpandedSections)
  useEffect(() => {
    try { sessionStorage.setItem(expandedSectionsKey, JSON.stringify(expandedSections)) } catch { /* Expansion still works when storage is unavailable. */ }
  }, [expandedSections])
  function toggleSection(section: string) {
    setExpandedSections(current => current.includes(section) ? current.filter(item => item !== section) : [...current, section])
  }
  return (
    <div ref={touchFeedbackRef} data-chat={chat ?? undefined} className="markets-page home-route home-tabs-page market-redesign min-w-0 [--home-spark-height:32px] [--ob-glass-edge:var(--ob-soft-glass-edge)] [--ob-glass-fill:var(--ob-soft-glass-fill)] [--ob-glass-shadow:var(--ob-soft-glass-shadow)] [--ob-glass-sheen:var(--ob-soft-glass-sheen)]">
      <h1 className="sr-only">마켓</h1>
      <ErrorBoundary message="마켓 소식을 표시할 수 없습니다."><MarketPromotions /></ErrorBoundary>
      <div className="home-market-status flex min-h-11 items-center justify-end gap-2 text-[12px] text-muted">
        <p className="mr-auto min-w-0 py-2 text-xs leading-5">
          <span className="max-[359px]:text-[11px] md:hidden">{t('marketPriceNoticeShort')}</span>
          <span className="hidden md:inline">{t('marketPriceNotice')}</span>
        </p>
        <PriceGuidePopover />
      </div>
      <ErrorBoundary message="주요 종목을 표시할 수 없습니다."><MarketSpotlight layout={chat} /></ErrorBoundary>
      <div className="market-bottom-summary">
        <div className="market-index-summary">
          <div className="home-section-heading market-summary-heading"><h2>{locale === 'ko' ? '주요 지수·환율' : 'Indices & FX'}</h2></div>
          <div className="market-summary-columns" aria-hidden="true"><span /><span>{locale === 'ko' ? '현재값' : 'Value'}</span><span>{locale === 'ko' ? '등락률' : 'Change'}</span></div>
          <div className="home-sections home-indicator-sections">
            {indicatorGroups.filter(group => ['indices', 'rates-commodities'].includes(group.section)).map(group => <ErrorBoundary key={group.section} message={`${t(group.title)} 정보를 표시할 수 없습니다.`}><IndicatorSection group={group} expanded={expandedSections.includes(group.section)} onToggle={() => toggleSection(group.section)} /></ErrorBoundary>)}
          </div>
        </div>
      </div>
      {chat === 'sides' && <aside className="market-margin" aria-label={locale === 'ko' ? '주요 지수와 환율' : 'Indices and FX'}><IndexLists /></aside>}
      {chat && <ChatColumn><ErrorBoundary message="채팅을 표시할 수 없습니다."><Suspense fallback={null}>{example && ChatExample ? <ChatExample /> : <LiveChatRoom />}</Suspense></ErrorBoundary></ChatColumn>}
    </div>
  )
}
