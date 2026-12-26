import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { useArenaListPoll } from '../../lib/arena/arena-notices'
import { ArenaOrderPages } from './ArenaOrderPages'
import { ArenaActivityTabs } from './ArenaActivityTabs'
import { hasNoRecords, focusHoldingChart } from '../../lib/arena/history-display'
import { OrderHistoryPanel } from '../../shared/trading/OrderHistoryPanel'
import { unknownInstrument } from '../../shared/trading/order-history-text'
import { ActivityEmpty } from '../../shared/trading/OrderRecord'
import { ArenaHoldingQuotes, ArenaHoldingRailRows, ArenaMobileHoldingPrice, ArenaMobileHoldingValue } from './ArenaHoldingValue'
import { useSpotCosts } from '../../lib/arena/use-spot-costs'
import { useHoldingRail } from '../../shared/trading/HoldingRail'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { MarketDataProvider } from '../../lib/market/context'
import { ReadError, TradingPageControl } from '../../shared/trading/TradingPageControl'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { type Account, type Product } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { tradingPath, type Position } from '../../lib/arena/trading'
import { arenaSpotMetalSize, arenaSpotUnit, isArenaOpeningProduct, isArenaSellOnlyProduct } from '../../lib/arena/product-universe'
import { useHeldSpotProduct } from '../../lib/arena/use-held-spot-product'
import { instrumentName, isEnergyTradingProduct, sortTradingProducts, personalAsset } from '../../lib/personal/api'
import { ArenaOrderTicket } from './ArenaOrderTicket'
import { TradingNews } from '../../shared/trading/TradingNews'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'
import '../../shared/trading/trading-terminal.css'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { HaltedHolding } from '../../shared/trading/HaltedHolding'
import { SplitHolding } from '../../shared/trading/SplitHolding'
import { recentSplit } from '../../lib/trading/split'
import { useSplitAdjustments } from '../../lib/trading/use-split-adjustments'
import { HoldingEmpty, HoldingQuantity, MobileHolding } from '../../shared/trading/HoldingValues'
import { MobileOrderDock, MobileOrderSheet } from '../../shared/trading/MobileOrderFlow'
import { TradingSkeleton } from '../../shared/trading/TradingSkeleton'
import { useMobileMarket, usePhoneLayout, type OrderSide } from '../../shared/trading/use-mobile-market'
import { averagePrice } from '../../lib/arena/spot-costs'
import type { AccountValuation, HaltedLeg } from '../../lib/arena/live-equity'
import { SpotActivity } from './ArenaSpotActivity'

export function ArenaSpotWorkspace({ reservedOrders, member, competitionId: id, account, buyingPowerLabel, phoneCard, railCard, snapshot, visibilityControl, revision, refresh, halted }: { reservedOrders: boolean; member: string; competitionId: string; account: Account; buyingPowerLabel: string; phoneCard: ReactNode; railCard: (rows: ReactNode, page: ComponentProps<typeof TradingPageControl>['data'], count: number) => ReactNode; snapshot?: AccountValuation; visibilityControl: ReactNode; revision: number; refresh: () => void; halted?: Map<string, HaltedLeg> }) {
  const listPoll = useArenaListPoll(), phone = usePhoneLayout()
  const products = useTradingPage<Product>(id, 'spot-products', revision)
  const positions = useTradingPage<Position>(id, 'spot-positions', revision, false, listPoll)
  const rail = useHoldingRail('arena', positions)
  const splits = useSplitAdjustments('arena', `${tradingPath(id)}/split-adjustments`, positions.items.length > 0, revision)
  const costs = useSpotCosts(member, id, positions.items, revision, splits)
  const [selection, setSelection] = useState('')
  // As in practice, a phone lists first and the address opens one instrument. It holds the rule: a holding's market may not be listed.
  const mobile = useMobileMarket()
  const openRule = phone ? mobile.market : null
  const detail = openRule !== null, phoneHome = phone && !detail
  const chosen = openRule ?? selection
  const [orderSide, setOrderSide] = useState<OrderSide | null>(null)
  const heldRuleIds = new Set(positions.items.filter(p => Number(p.quantity) > 0).map(p => p.productRuleId))
  const openingProducts = products.items.filter(item => isArenaOpeningProduct(item))
  const sellOnlyHoldings = products.items.filter(item => heldRuleIds.has(item.id) && isArenaSellOnlyProduct(item))
  const visibleProducts = sortTradingProducts([...openingProducts, ...sellOnlyHoldings.filter(isEnergyTradingProduct)])
  const selectedHolding = positions.items.find(p => p.productRuleId === chosen && heldRuleIds.has(chosen))
  const listed = selectedHolding && products.items.find(p => p.id === selectedHolding.productRuleId
    && p.instrumentId === selectedHolding.instrumentId && p.currency === selectedHolding.currency)
  const lookup = useHeldSpotProduct(id, listed ? undefined : selectedHolding)
  const found = selectedHolding ? listed ?? lookup.product : visibleProducts.find(p => p.id === chosen)
  // A reread starts at the first page again and a sale can empty the holding; the open instrument keeps its last product.
  const [opened, setOpened] = useState<{ product: Product; heldOnly: boolean } | null>(null)
  if (detail && found && (opened?.product !== found || opened.heldOnly !== !!lookup.product)) setOpened({ product: found, heldOnly: !!lookup.product })
  const kept = detail && !found && opened?.product.id === openRule ? opened : null
  const [firstId, setFirstId] = useState<string>()
  const product = found ?? kept?.product ?? (detail || selectedHolding ? null : visibleProducts.find(p => p.id === firstId) ?? visibleProducts[0] ?? null)
  // A later page of the list does not put another instrument under an order being typed.
  if (!phone && !found && product && product.id !== firstId) setFirstId(product.id)
  const heldOnly = kept?.heldOnly ?? !!lookup.product
  // An address may name an instrument on a later page of either list: read on until it shows up or both end.
  const missingRule = detail && !product && !selectedHolding && !products.loading && !products.error && !positions.loading && !positions.error
  const unknownRule = missingRule && products.next === null && positions.next === null
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `more` is rebuilt each render; each finished page asks for the next.
  useEffect(() => { if (missingRule) { products.more(); positions.more() } }, [missingRule, products.next, positions.next])
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `mobile` is rebuilt each render; close once per unknown address.
  useEffect(() => { if (unknownRule) mobile.close() }, [unknownRule])
  // Only the first read shows the placeholder: a later one must not unmount a ticket with an order in flight.
  const [ready, setReady] = useState(false)
  if (!ready && !products.loading) setReady(true)
  const orderAsset = product && personalAsset(product)
  const position = useArenaRead<Position>(product ? `${tradingPath(id)}/spot-positions/${encodeURIComponent(product.id)}` : null, true, revision, true, listPoll)
  const available = position.failed ? null : position.data?.availableQuantity ?? null
  const [historyOpen, setHistoryOpen] = useState(false)
  const terminal = useRef<HTMLElement>(null)
  function select(rule: string) {
    if (!phone) { setSelection(rule); return }
    setOrderSide(null); mobile.open(rule)
  }
  function openHolding(rule: string, row?: HTMLElement) {
    select(rule)
    if (row) focusHoldingChart(row)
  }
  const basisOf = (p: Position) => {
    const rebuilt = costs?.get(p.productRuleId + '/' + p.currency)
    return rebuilt?.quantity.eq(p.quantity) ? rebuilt : undefined
  }
  const charted = product ? positions.items.find(p => p.productRuleId === product.id && p.currency === product.currency) : undefined
  const chartedBasis = charted && basisOf(charted)
  function openOrderChart(rule: string) {
    const row = terminal.current?.querySelector<HTMLElement>('.activity-records')
    if (row) openHolding(rule, row)
  }
  const holdings = positions.items.map(p => {
    const item = products.items.find(item => item.id === p.productRuleId && item.instrumentId === p.instrumentId && item.currency === p.currency)
    const unit = arenaSpotUnit({ marketId: item?.marketId ?? '', unit: p.unit }), step = item?.quantityStep ?? null
    const sellOnly = !item || !isArenaOpeningProduct(item)
    const basis = basisOf(p)
    const haltedLeg = halted?.get(p.productRuleId), split = recentSplit(splits, split => split.productRuleId === p.productRuleId)
    return {
      p, item, sellOnly, split, canOpen: heldRuleIds.has(p.productRuleId), name: instrumentName(p.instrumentId),
      quantity: <HoldingQuantity position={p} unit={unit} step={step} sellOnly={sellOnly} />,
      held: <CompactAmount value={p.quantity} unit={unit} quantityStep={step} showRawValue={false} />,
      notes: <>{haltedLeg && <HaltedHolding at={haltedLeg.at} />}
        <SplitHolding item={split} /></>,
      value: { snapshot, rule: p.productRuleId, instrumentId: p.instrumentId, currency: p.currency, quantity: p.quantity,
        halted: haltedLeg, priceTick: item?.priceTick, cost: basis?.amount, average: basis && averagePrice(basis) },
    }
  })
  if (!ready) return <TradingSkeleton label="대회 거래 준비" account="arena" />
  const chartIds = orderAsset && !phoneHome ? [orderAsset.id] : []
  const alerts = <>
    {position.error && <ReadError message={position.error} onRetry={position.reload} />}
    {lookup.error && <ReadError message={lookup.error} onRetry={lookup.reload} />}
  </>
  const chartRule = product?.id ?? selectedHolding?.productRuleId
  /** Under the phone's tab every order; in the ticket those of the instrument on the chart. */
  const orderPages = (rule?: string) => <ArenaOrderPages id={id} revision={revision} rule={rule}>{(rows, empty, pages) =>
    <SpotActivity history={rows} empty={empty} pages={pages} rule={rule} ticket={!!rule} id={id} revision={revision} refresh={refresh} products={products.items} onOpenChart={rule ? undefined : openOrderChart} />}</ArenaOrderPages>
  const ticket = <ArenaOrderTicket reservedOrders={reservedOrders} member={member} competitionId={id} product={product} heldOnly={heldOnly} available={available} buyingPowerLabel={buyingPowerLabel} enabled={account.tradingEnabled} onChanged={refresh} onPlaced={() => setOrderSide(null)} side={orderSide ?? undefined}
    history={phone ? undefined : { open: historyOpen, setOpen: setHistoryOpen, panel: <ErrorBoundary message="주문 내역을 표시할 수 없습니다.">
      {chartRule ? orderPages(chartRule) : <OrderHistoryPanel><ActivityEmpty title={unknownInstrument} /></OrderHistoryPanel>}
    </ErrorBoundary> }} />
  const orders = (children: ReactNode) => <ErrorBoundary message="주문 화면을 표시할 수 없습니다."><MarketDataProvider ids={chartIds} includeKrw>{children}</MarketDataProvider></ErrorBoundary>
  const activity = <ArenaActivityTabs holdingsLabel="보유 종목" visibilityControl={visibilityControl} orders={orderPages()}>
    <section aria-label="보유 종목">
      {holdings.length > 0 && <ul className="mobile-holdings" aria-label="보유 종목별 수량과 평가 손익">{holdings.map(({ p, item, sellOnly, canOpen, name, quantity, notes, value }) =>
        <MobileHolding key={p.productRuleId} icon={(item && personalAsset(item)?.icon) ?? 'market-index'} name={name} label={`${name} ${sellOnly ? '매도' : '차트 보기'}`}
          details={quantity} price={<ArenaMobileHoldingPrice {...value} />} notes={notes} value={<ArenaMobileHoldingValue {...value} />}
          onOpen={canOpen ? () => openHolding(p.productRuleId) : undefined} />)}</ul>}
      {hasNoRecords(positions) && <HoldingEmpty>대회에서 매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</HoldingEmpty>}
      <TradingPageControl data={positions} />
    </section>
  </ArenaActivityTabs>
  return <MarketDataProvider ids={chartIds} marketDisplay="detail" includeKrw><section className="arena-terminal" ref={terminal} aria-label="대회 거래 화면" data-mobile-view={phone ? detail ? 'detail' : 'home' : undefined}>
    {phoneHome && <ArenaHoldingQuotes rows={positions.items} snapshot={snapshot}>
      <ErrorBoundary message="성과를 표시할 수 없습니다.">{phoneCard}</ErrorBoundary>
      {activity}
    </ArenaHoldingQuotes>}
    <div className="terminal-workspace">
      {!detail && <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={visibleProducts} selectedId={phone ? undefined : product?.id} onSelect={select} top={!phone && rail.place} waiting={!phone && rail.waiting}
        note={item => isEnergyTradingProduct(item) ? '매도 전용' : arenaSpotMetalSize(item) && `${arenaSpotMetalSize(item)} 단위`} empty={!products.loading && !products.error} pages={products} /></ErrorBoundary>}
      {!phoneHome && <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트"><ErrorBoundary message="시세 분석을 표시할 수 없습니다.">
        <TradingMarketAnalysis product={product} sharedQuote onBack={detail ? mobile.close : undefined}
          position={charted && product && chartedBasis ? { ...charted, marketId: product.marketId, averageEntryPrice: averagePrice(chartedBasis) } : undefined} />
      </ErrorBoundary></section>}
      {!phone && <TradingNews assetId={orderAsset?.id} />}
      {!phone && orders(<div className="arena-order-column flex-col">{alerts}{ticket}</div>)}
    </div>
    {detail && <>
      {alerts}
      <MobileOrderDock onOrder={setOrderSide} buyDisabled={heldOnly || (product !== null && isArenaSellOnlyProduct(product))} />
      <MobileOrderSheet open={orderSide !== null} title={orderAsset?.name.ko ?? product?.code ?? '주문'} onClose={() => setOrderSide(null)}>{orders(ticket)}</MobileOrderSheet>
    </>}
    {!phone && <ArenaHoldingQuotes selectedId={orderAsset?.id} rows={positions.items} snapshot={snapshot}>
      {rail.node && createPortal(<ErrorBoundary message="보유 종목을 표시할 수 없습니다.">{railCard(<ArenaHoldingRailRows rows={holdings.map(({ p, item, split, canOpen, name, held, value }) => ({
        value, name, split, quantity: held, icon: (item && personalAsset(item)?.icon) ?? 'market-index',
        selected: p.productRuleId === product?.id, onChoose: canOpen ? () => select(p.productRuleId) : undefined }))} />, positions, holdings.length)}</ErrorBoundary>, rail.node)}
    </ArenaHoldingQuotes>}
  </section></MarketDataProvider>
}
