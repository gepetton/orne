import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { marketBinding } from '../../lib/market/api'
import { useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { personalAsset, personalPath, isPersonalTradingProduct, sortTradingProducts, type Product, type Valuation, type ValuationSummary } from '../../lib/personal/api'
import { usePersonalAccount, usePersonalNotices, usePersonalPage } from '../../lib/personal/use-personal'
import { useArenaRead } from '../../lib/arena/use-arena'
import { MarketDataProvider } from '../../lib/market/context'
import { ChartSkeleton } from '../../shared/chart/ChartSkeleton'
import { PersonalTradingActivity, PersonalPageControl as PageControl } from './PersonalTradingActivity'
import { PersonalOrderTicket } from './PersonalOrderTicket'
import { PersonalAccountCard } from './PersonalAccountCard'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'
import { MobileOrderDock, MobileOrderSheet } from '../../shared/trading/MobileOrderFlow'
import { useMobileMarket, usePhoneLayout, type OrderSide } from '../../shared/trading/use-mobile-market'
import '../../shared/trading/trading-terminal.css'

const desktopLayout = () => window.matchMedia('(min-width: 1024px)')
function subscribeLayout(listener: () => void) {
  const query = desktopLayout()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

export function PersonalTradingSkeleton() {
  return <div className="terminal-workspace" aria-busy="true" aria-label="모의매매 준비">
    <div className="space-y-6 p-5" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row} className="h-8 rounded bg-line/40 motion-safe:animate-pulse" />)}</div>
    <ChartSkeleton className="h-[430px]" />
    <div className="space-y-6 p-5" aria-hidden="true">{[0, 1, 2].map(row => <div key={row} className="h-11 rounded bg-line/40 motion-safe:animate-pulse" />)}</div>
  </div>
}
export function PersonalTradingContent({ member }: { member: string }) {
  const [revision, setRevision] = useState(0)
  const account = usePersonalAccount(revision)
  if (account.status === 'loading') return <PersonalTradingSkeleton />
  if (account.status === 'error') return <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><p role="alert">{account.error}</p><button className="feature-button whitespace-nowrap" onClick={() => setRevision(n => n + 1)}>다시 불러오기</button></div>
  return <Workspace member={member} revision={revision} refresh={() => setRevision(n => n + 1)} />
}
function Workspace({ member, revision: base, refresh }: { member: string; revision: number; refresh: () => void }) {
  const products = usePersonalPage<Product>('products', base)
  // Pushed order, fill and position notices reread the account pages; polling slows while live.
  const notices = usePersonalNotices()
  const revision = base + notices.version
  const valuations = usePersonalPage<Valuation>('valuation', revision, 15000)
  const desktop = useSyncExternalStore(subscribeLayout, () => desktopLayout().matches, () => false)
  const phone = usePhoneLayout()
  const { data } = useArenaRead<ValuationSummary>(desktop || phone ? `${personalPath}/valuation-summary` : null, true, revision, false, 15000)
  const summary = data?.currency === 'KRW' ? data : undefined
  const [chosen, setSelection] = useState<{ productId: string } | { holdingMarketId: string } | null>(null)
  // A guest who logs in from an instrument returns with ?market= and keeps that instrument selected.
  const [params] = useSearchParams()
  const chartPanel = useRef<HTMLElement>(null)
  const visibleProducts = sortTradingProducts(products.items.filter(isPersonalTradingProduct))
  // On a phone the list is home and ?market= is the open instrument, so the address decides the selection.
  const mobile = useMobileMarket()
  const openMarket = phone ? mobile.market : null
  const detail = openMarket !== null
  const [orderSide, setOrderSide] = useState<OrderSide | null>(null)
  const chosenMarket = chosen && ('holdingMarketId' in chosen ? chosen.holdingMarketId : visibleProducts.find(item => item.id === chosen.productId)?.marketId)
  const addressed = openMarket !== null && chosenMarket !== openMarket ? visibleProducts.find(item => item.marketId === openMarket) : undefined
  const selection = openMarket === null || chosenMarket === openMarket ? chosen
    : addressed && !valuations.items.some(item => item.position.marketId === openMarket && item.sellOnlyProduct)
      ? { productId: addressed.id } : { holdingMarketId: openMarket }
  function openHoldingChart(holdingMarketId: string) {
    const listed = visibleProducts.find(item => item.marketId === holdingMarketId)
    const sellOnly = valuations.items.some(item => item.position.marketId === holdingMarketId && item.sellOnlyProduct)
    setSelection(listed && !sellOnly ? { productId: listed.id } : { holdingMarketId })
    if (phone) { mobile.open(holdingMarketId); return }
    chartPanel.current?.focus({ preventScroll: true })
    chartPanel.current?.scrollIntoView({ block: 'start' })
  }
  const selectedHolding = selection && 'holdingMarketId' in selection
    ? valuations.items.find(item => item.position.marketId === selection.holdingMarketId) : undefined
  const holding = selectedHolding?.position
  const contract = selectedHolding?.sellOnlyProduct
  const saleProduct = contract && holding && !valuations.error && Number(holding.quantity) > 0
    && contract.id === selectedHolding.productId && contract.marketId === holding.marketId
    && contract.currency === holding.currency && contract.unit === holding.unit ? contract : null
  const listedHoldingProduct = holding && !valuations.error && Number(holding.quantity) > 0
    ? products.items.find(item => item.marketId === holding.marketId && item.currency === holding.currency
      && item.unit === holding.unit && (!selectedHolding?.productId || selectedHolding.productId === item.id))
    : undefined
  const product = selection && 'holdingMarketId' in selection
    ? contract ? saleProduct : listedHoldingProduct ?? null
    : visibleProducts.find(item => item.id === selection?.productId)
      ?? visibleProducts.find(item => item.marketId === params.get('market')) ?? visibleProducts[0] ?? null
  const position = holding ?? valuations.items.find(item => item.position.marketId === product?.marketId)?.position
  const orderAsset = product && personalAsset(product)
  const available = position?.availableQuantity ?? '0'
  const quotedHoldings = valuations.items.map(item => item.position).filter(p => (p.currency === 'KRW' || p.currency === 'USD') && marketBinding(p.instrumentId))
  const includeHoldingKrw = quotedHoldings.some(p => p.currency === 'KRW' && marketBinding(p.instrumentId)?.currency === 'USD')
  if (products.loading && !products.items.length) return <PersonalTradingSkeleton />
  const ticket = <ErrorBoundary message="주문 화면을 표시할 수 없습니다."><MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} includeKrw>
    <PersonalOrderTicket member={member} product={product} sellOnlyHolding={!!saleProduct} available={available} availableBuyAmountKrw={desktop ? summary?.availableBuyAmountKrw ?? null : undefined} onChanged={refresh} side={orderSide ?? undefined} />
  </MarketDataProvider></ErrorBoundary>
  const activity = <MarketDataProvider ids={quotedHoldings.map(p => p.instrumentId)} includeKrw={includeHoldingKrw}>
    <ErrorBoundary message="거래 내역을 표시할 수 없습니다."><PersonalTradingActivity revision={revision} pollMs={notices.live ? 60000 : 15000} refresh={refresh} products={products.items} valuations={valuations} onOpenChart={openHoldingChart} desktop={desktop} summary={summary} /></ErrorBoundary>
  </MarketDataProvider>
  // Phone home follows the account first: summary, then holdings and orders, then what can be traded.
  const phoneHome = phone && !detail
  return <section className="arena-terminal" aria-label="개인 모의매매 거래 화면" data-mobile-view={phone ? detail ? 'detail' : 'home' : undefined}>
    {phoneHome && <><PersonalAccountCard summary={summary} />{activity}</>}
    <div className="terminal-workspace">
      {!detail && <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={visibleProducts} selectedId={phone ? undefined : product?.id} empty={!products.loading && !products.error} onSelect={productId => {
        setSelection({ productId })
        const marketId = visibleProducts.find(item => item.id === productId)?.marketId
        if (phone && marketId) mobile.open(marketId)
      }}>
        <PageControl data={products} />
      </TradingInstrumentList></ErrorBoundary>}
      {(!phone || detail) && <section className="min-w-0" ref={chartPanel} tabIndex={-1} aria-label="선택한 종목 차트">
        <ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} holding={holding} position={valuations.error ? undefined : position} onBack={detail ? mobile.close : undefined} /></ErrorBoundary>
      </section>}
      {!phone && ticket}
    </div>
    {detail && <>
      <MobileOrderDock onOrder={setOrderSide} buyDisabled={!!saleProduct || (product !== null && !isPersonalTradingProduct(product))} />
      <MobileOrderSheet open={orderSide !== null} title={(orderAsset?.name.ko ?? product?.code ?? '주문')} onClose={() => setOrderSide(null)}>{ticket}</MobileOrderSheet>
    </>}
    {!phone && activity}
  </section>
}
