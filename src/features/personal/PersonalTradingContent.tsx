import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { marketBinding } from '../../lib/market/api'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { personalAsset, personalPath, isPersonalTradingProduct, sortTradingProducts, type Product, type Valuation, type ValuationSummary } from '../../lib/personal/api'
import { usePersonalAccount, usePersonalNotices, usePersonalPage } from '../../lib/personal/use-personal'
import { useArenaRead } from '../../lib/arena/use-arena'
import { followedHoldings } from '../../lib/personal/live-holdings'
import { LivePricesProvider } from '../../lib/trading/use-live-prices'
import { MarketDataProvider } from '../../lib/market/context'
import { useSplitAdjustments } from '../../lib/trading/use-split-adjustments'
import { PersonalOrderHistory } from './PersonalOrderHistory'
import { PersonalTradingActivity } from './PersonalTradingActivity'
import { PracticeRail } from './PracticeRail'
import { PersonalOrderTicket } from './PersonalOrderTicket'
import { PersonalAccountCard } from './PersonalAccountCard'
import { useHoldingRail } from '../../shared/trading/HoldingRail'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { TradingSkeleton } from '../../shared/trading/TradingSkeleton'
import { TradingNews } from '../../shared/trading/TradingNews'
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

export function PersonalTradingSkeleton({ account = false }: { account?: boolean }) { return <TradingSkeleton label="모의매매 준비" account={account} /> }
export function PersonalTradingContent({ member }: { member: string }) {
  const [revision, setRevision] = useState(0)
  const account = usePersonalAccount(revision)
  if (account.status === 'loading') return <PersonalTradingSkeleton account />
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
  const rail = useHoldingRail('practice', valuations)
  const [historyOpen, setHistoryOpen] = useState(false)
  const splits = useSplitAdjustments('personal', `${personalPath}/split-adjustments`, !phone && (valuations.items.length > 0 || historyOpen), revision)
  const { data, error: summaryError } = useArenaRead<ValuationSummary>(desktop || phone ? `${personalPath}/valuation-summary` : null, true, revision, false, 15000)
  const summary = data?.currency === 'KRW' ? data : undefined
  const [chosen, setSelection] = useState<{ productId: string } | { holdingMarketId: string } | null>(null)
  // A guest who logs in from an instrument returns with ?market= and keeps that instrument selected.
  const [params] = useSearchParams()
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
  // An address for an instrument that is neither listed nor held (gone from the server, or mistyped)
  // returns to the list, but only once every page of both lists has been read.
  // Until then it reads on, so an instrument on a later page still opens.
  const missingMarket = openMarket !== null && !products.loading && !products.error && !valuations.loading && !valuations.error
    && !visibleProducts.some(item => item.marketId === openMarket) && !valuations.items.some(item => item.position.marketId === openMarket)
  const unknownMarket = missingMarket && products.next === null && valuations.next === null
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `more` is rebuilt each render and waits for a refresh to end.
  useEffect(() => { if (missingMarket) { products.more(); valuations.more() } }, [missingMarket, products.next, valuations.next, products.refreshing, valuations.refreshing])
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `mobile` is rebuilt each render; close once per unknown address.
  useEffect(() => { if (unknownMarket) mobile.close() }, [unknownMarket])
  function chooseHolding(holdingMarketId: string) {
    const listed = visibleProducts.find(item => item.marketId === holdingMarketId)
    const sellOnly = valuations.items.some(item => item.position.marketId === holdingMarketId && item.sellOnlyProduct)
    setSelection(listed && !sellOnly ? { productId: listed.id } : { holdingMarketId })
  }
  function openMobileChart(holdingMarketId: string) {
    chooseHolding(holdingMarketId)
    setOrderSide(null); mobile.open(holdingMarketId)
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
  const [firstId, setFirstId] = useState<string>()
  const product = selection && 'holdingMarketId' in selection
    ? contract ? saleProduct : listedHoldingProduct ?? null
    : visibleProducts.find(item => item.id === selection?.productId)
      ?? visibleProducts.find(item => item.marketId === params.get('market')) ?? visibleProducts.find(item => item.id === firstId) ?? visibleProducts[0] ?? null
  // A later page of the list does not put another instrument under an order being typed.
  if (!selection && product && product.id !== firstId) setFirstId(product.id)
  const position = holding ?? valuations.items.find(item => item.position.marketId === product?.marketId)?.position
  const orderAsset = product && personalAsset(product)
  const available = position?.availableQuantity ?? '0'
  const quotedHoldings = valuations.items.map(item => item.position).filter(p => (p.currency === 'KRW' || p.currency === 'USD') && marketBinding(p.instrumentId))
  const includeHoldingKrw = quotedHoldings.some(p => marketBinding(p.instrumentId)?.currency === 'USD')
  if (products.loading && !products.items.length) return <PersonalTradingSkeleton account />
  const listPollMs = notices.live ? 60000 : 15000
  const ticket = <ErrorBoundary message="주문 화면을 표시할 수 없습니다."><MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} includeKrw>
    <PersonalOrderTicket member={member} product={product} sellOnlyHolding={!!saleProduct} available={available} availableBuyAmountKrw={desktop ? summary?.availableBuyAmountKrw ?? null : undefined} onChanged={refresh} onPlaced={() => setOrderSide(null)} side={orderSide ?? undefined}
      history={phone ? undefined : { open: historyOpen, setOpen: setHistoryOpen, panel: <ErrorBoundary message="주문 내역을 표시할 수 없습니다.">
        <PersonalOrderHistory revision={revision} pollMs={listPollMs} refresh={refresh} products={products.items} splits={splits}
          ticket={{ productId: product?.id ?? selectedHolding?.productId ?? undefined, marketId: product?.marketId ?? holding?.marketId }} />
      </ErrorBoundary> }} />
  </MarketDataProvider></ErrorBoundary>
  const holdings = (children: ReactNode) => <MarketDataProvider ids={quotedHoldings.map(p => p.instrumentId)} includeKrw={includeHoldingKrw}>
    <LivePricesProvider items={followedHoldings(valuations.items)}>{children}</LivePricesProvider>
  </MarketDataProvider>
  // Phone home follows the account first: summary, then holdings and orders, then what can be traded.
  const phoneHome = phone && !detail
  return <section className="arena-terminal" aria-label="개인 모의매매 거래 화면" data-mobile-view={phone ? detail ? 'detail' : 'home' : undefined}>
    {phoneHome && holdings(<><PersonalAccountCard summary={summary} valuations={valuations.items} complete={!valuations.error && !valuations.loading && valuations.next === null} /><ErrorBoundary message="거래 내역을 표시할 수 없습니다."><PersonalTradingActivity revision={revision} pollMs={listPollMs} refresh={refresh} products={products.items} valuations={valuations} onOpenChart={openMobileChart} /></ErrorBoundary></>)}
    <div className="terminal-workspace">
      {!detail && <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={visibleProducts} selectedId={phone ? undefined : product?.id} empty={!products.loading && !products.error} top={!phone && rail.place} waiting={!phone && rail.waiting} pages={products} onSelect={productId => {
        setSelection({ productId })
        const marketId = visibleProducts.find(item => item.id === productId)?.marketId
        if (phone && marketId) { setOrderSide(null); mobile.open(marketId) }
      }} /></ErrorBoundary>}
      {(!phone || detail) && <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트">
        <ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} holding={holding} position={valuations.error ? undefined : position} onBack={detail ? mobile.close : undefined} /></ErrorBoundary>
      </section>}
      {!phone && <TradingNews assetId={(orderAsset ?? (holding && personalAsset(holding)))?.id} />}
      {!phone && ticket}
    </div>
    {detail && <>
      <MobileOrderDock onOrder={setOrderSide} buyDisabled={!!saleProduct || (product !== null && !isPersonalTradingProduct(product))} />
      <MobileOrderSheet open={orderSide !== null} title={(orderAsset?.name.ko ?? product?.code ?? '주문')} onClose={() => setOrderSide(null)}>{ticket}</MobileOrderSheet>
    </>}
    {!phone && rail.node && holdings(createPortal(<ErrorBoundary message="보유 종목을 표시할 수 없습니다."><PracticeRail splits={splits} valuations={valuations} products={products.items} complete={!valuations.error && !valuations.loading && valuations.next === null} summary={summary}
      awaited={desktop && !summaryError} selectedMarket={product?.marketId ?? holding?.marketId} onChoose={chooseHolding} /></ErrorBoundary>, rail.node))}
  </section>
}
