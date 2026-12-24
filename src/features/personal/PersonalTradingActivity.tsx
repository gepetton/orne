import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { cancelPersonal, personalAsset, personalError, personalPath, personalQuantityUnit, instrumentName, orderStatus, sortTradingProducts, type Product, type Trade, type Receipt, type Valuation, type ValuationSummary } from '../../lib/personal/api'
import { usePersonalPage } from '../../lib/personal/use-personal'
import { useOrderHistory } from '../../lib/personal/use-order-history'
import { useArenaRead } from '../../lib/arena/use-arena'
import { practiceShareSnapshot } from '../../lib/asset-share'
import { HomeAssetIcon } from '../market/HomeAssetIcon'
import { ArenaPromo } from '../../shared/promotions/ArenaPromo'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import { ShareActions } from '../market/AssetShareActions'
import { PersonalOrderTrades } from './PersonalTradeDetail'
import { HoldingCells, HoldingEmpty, HoldingQuantity, HoldingTable, MobileHolding, MobileHoldingPrice, MobileHoldingValue, type HoldingAmounts } from '../../shared/trading/HoldingValues'
import { holdingQuoteId, partialTotalNote, practiceTotals, valuedHolding } from '../../lib/personal/live-holdings'
import { useLivePrice, useLivePrices } from '../../lib/trading/use-live-prices'
import { HaltedHolding } from '../../shared/trading/HaltedHolding'
import { haltedTotalNote, isHalted } from '../../lib/trading/halt'
import { SplitHolding } from '../../shared/trading/SplitHolding'
import { recentSplit, soldRemainder, splitReasonNote, splitRemainderNote, type SplitAdjustment } from '../../lib/trading/split'
import { useSplitAdjustments } from '../../lib/trading/use-split-adjustments'
import { ActivityEmpty, OrderRecord, RecordTime } from '../../shared/trading/OrderRecord'
import { ReservedCondition } from '../../shared/trading/ReservedCondition'
import { OrderPager, TradingPageControl } from '../../shared/trading/TradingPageControl'
import '../../shared/trading/trading-activity.css'

const tabs = ['보유 종목', '주문 내역'] as const
function TradeAmount({ orderId }: { orderId: string }) {
  const { data: receipt } = useArenaRead<Receipt>(`${personalPath}/orders/${encodeURIComponent(orderId)}`, true)
  // A market IOC records one trade, including all the price levels filled in its execution.
  const tradeId = receipt?.tradeIds.length === 1 ? receipt.tradeIds[0] : undefined
  const { data: trade } = useArenaRead<Trade>(tradeId ? `${personalPath}/trades/${encodeURIComponent(tradeId)}` : null, true)
  return trade && <><CompactAmount value={trade.notional} unit={trade.currency} />{' '}</>
}
function Asset({ marketId, instrumentId, product, fallback, children, onOpenChart }: { marketId?: string; instrumentId?: string; product?: Product; fallback?: string; children?: ReactNode; onOpenChart?: (marketId: string) => void }) {
  const asset = marketId ? personalAsset({ marketId }) : undefined
  const name = asset?.name.ko ?? (instrumentId ? instrumentName(instrumentId) : product?.code ?? fallback ?? '알 수 없는 상품')
  const content = <><HomeAssetIcon symbol={asset?.icon ?? 'market-index'} size={28} /><span><strong>{name}</strong><small>{children ?? asset?.symbol ?? product?.code ?? marketId}</small></span></>
  if (asset && marketId && onOpenChart) {
    return <button type="button" className="activity-asset cursor-pointer text-left" aria-label={`${name} 차트 보기`} onClick={() => onOpenChart(marketId)}>{content}</button>
  }
  return <div className="activity-asset">{content}</div>
}
type LiveHoldingProps = { valuation: Valuation; priceTick?: string | null }
function useHolding({ valuation, priceTick }: LiveHoldingProps): HoldingAmounts {
  const { position: p, evidence } = valuation
  const live = useLivePrice(holdingQuoteId(p))
  return { currency: p.currency, priceTick, price: isHalted(evidence) && evidence?.price != null ? evidence.price : live.price?.toFixed(), ...valuedHolding(valuation, live) }
}
function LiveCells(props: LiveHoldingProps) { return <HoldingCells average={props.valuation.position.averageEntryPrice} {...useHolding(props)} /> }
function LiveMobileValue(props: LiveHoldingProps) { return <MobileHoldingValue {...useHolding(props)} /> }
function LiveMobilePrice(props: LiveHoldingProps) { return <MobileHoldingPrice {...useHolding(props)} /> }
function HoldingTotals({ valuations, complete, summary }: { valuations: Valuation[]; complete: boolean; summary?: ValuationSummary }) {
  const shown = practiceTotals(valuations, complete, useLivePrices()), totals = shown ?? summary
  return <><dl className="activity-summary" aria-label="전체 보유 평가">
    <div><dt>총 평가금액</dt><dd><CompactAmount value={totals?.netProceedsKrw} unit="KRW" /></dd></div>
    <div><dt>평가손익</dt><dd>
      <CompactAmount value={totals?.unrealizedNetKrw} unit="KRW" profit />
      {totals?.unrealizedNetKrw != null && <span>(<CompactAmount value={totals.netReturnPercent} unit="%" />)</span>}
    </dd></div>
  </dl>
    {summary?.haltedQuoteAt && <p className="activity-summary-note">{haltedTotalNote}</p>}
    {!shown && summary?.status === 'partial' && <p className="activity-summary-note">{partialTotalNote}</p>}
  </>
}

function openHoldingFromCell(event: MouseEvent<HTMLTableSectionElement>) {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const target = event.target
  if (!(target instanceof Element) || target.closest('button, a') || window.getSelection()?.toString()) return
  target.closest('tr')?.querySelector<HTMLButtonElement>('button.activity-asset')?.click()
}

function holdingProduct({ position, productId, sellOnlyProduct }: Valuation, products: Product[]) {
  return sellOnlyProduct ?? products.find(item => item.currency === position.currency && (productId ? item.id === productId : item.marketId === position.marketId))
}

function CompactHoldings({ valuations, products, splits, complete, summary, onOpenChart }: { splits: SplitAdjustment[]; valuations: ReturnType<typeof usePersonalPage<Valuation>>; products: Product[]; complete: boolean; onOpenChart: (marketId: string) => void; summary?: ValuationSummary }) {
  const empty = complete && valuations.items.length === 0
  const returnPercent = summary?.netReturnPercent
  return <div className="activity-holdings">
    <div className="activity-summary-header flex-wrap">
      <HoldingTotals valuations={valuations.items} complete={complete} summary={summary} />
      <ShareActions capture={summary && returnPercent != null ? () => practiceShareSnapshot(returnPercent, summary.evaluatedAt) : null} copyLabel="공유 문구 복사" />
    </div>
    {valuations.items.length > 0 && <HoldingTable onClick={openHoldingFromCell}>{valuations.items.map(valuation => {
        const { position: p } = valuation
        const product = holdingProduct(valuation, products)
        return <tr key={p.marketId}>
          <td><Asset marketId={p.marketId} instrumentId={p.instrumentId} onOpenChart={onOpenChart}><HoldingQuantity position={p} unit={personalQuantityUnit(p)} step={product?.quantityStep ?? null} sellOnly={!!valuation.sellOnlyProduct} /></Asset>
            {isHalted(valuation.evidence) && <HaltedHolding at={valuation.evidence?.sourceAt} />}
            <SplitHolding item={recentSplit(splits, split => split.marketId === p.marketId)} /></td>
          <LiveCells valuation={valuation} priceTick={product?.priceTick} />
        </tr>
      })}</HoldingTable>}
    {empty && <HoldingEmpty>매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</HoldingEmpty>}
    <TradingPageControl data={valuations} />
  </div>
}

/** Phone holdings read as a list: what it is and how much on the left, its value and profit on the right. */
function MobileHoldings({ valuations, products, splits, onOpenChart }: { splits: SplitAdjustment[]; valuations: Valuation[]; products: Product[]; onOpenChart: (marketId: string) => void }) {
  return <ul className="mobile-holdings" aria-label="보유 종목별 수량과 평가 손익">{valuations.map(valuation => {
    const { position: p } = valuation
    const product = holdingProduct(valuation, products)
    const asset = personalAsset({ marketId: p.marketId })
    const name = asset?.name.ko ?? instrumentName(p.instrumentId)
    const unit = personalQuantityUnit(p)
    const step = product?.quantityStep ?? null
    return <MobileHolding key={p.marketId} icon={asset?.icon ?? 'market-index'} name={name} label={`${name} 차트 보기`} onOpen={asset && (() => onOpenChart(p.marketId))}
      details={<HoldingQuantity position={p} unit={unit} step={step} sellOnly={!!valuation.sellOnlyProduct} />}
      price={<LiveMobilePrice valuation={valuation} priceTick={product?.priceTick} />}
      notes={<>{isHalted(valuation.evidence) && <HaltedHolding at={valuation.evidence?.sourceAt} />}
        <SplitHolding item={recentSplit(splits, split => split.marketId === p.marketId)} /></>}
      value={<LiveMobileValue valuation={valuation} />} />
  })}</ul>
}

export function PersonalTradingActivity({ revision, refresh, products, valuations, desktop, summary, onOpenChart, pollMs = 15000 }: {
  revision: number; refresh: () => void; products: Product[]; valuations: ReturnType<typeof usePersonalPage<Valuation>>
  desktop: boolean; onOpenChart: (marketId: string) => void; summary?: ValuationSummary; pollMs?: number
}) {
  const arenaOpen = useSiteFeatures().arena
  const [activeTab, setTab] = useState(0)
  const lastTab = tabs.length - 1
  const orderHistory = useOrderHistory(activeTab === 1, revision, pollMs)
  const historicalProductIds = orderHistory.knownProductIds.filter(productId => !products.some(product => product.id === productId))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<string | null>(null)
  // Read for the holdings shown, or once the orders are opened; a sold remainder appears only here.
  const splits = useSplitAdjustments('personal', `${personalPath}/split-adjustments`, valuations.items.length > 0 || activeTab > 0, revision)
  const remainders = splits.filter(soldRemainder)
  const selectedMarket = products.find(product => product.id === orderHistory.productId)?.marketId
  const orderRemainders = orderHistory.page === 1 && !orderHistory.loading
    ? remainders.filter(item => !orderHistory.productId || item.marketId === selectedMarket) : []
  const holdingsComplete = !valuations.error && !valuations.loading && valuations.next === null
  const id = useId(), buttons = useRef<(HTMLButtonElement | null)[]>([])
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index === lastTab ? 0 : index + 1) : event.key === 'ArrowLeft' ? (index === 0 ? lastTab : index - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? lastTab : null
    if (next === null) return
    event.preventDefault(); setTab(next); buttons.current[next]?.focus()
  }
  async function cancel(orderId: string) {
    if (busy) return
    setBusy(orderId); setError('')
    try { await cancelPersonal(orderId); refresh() }
    catch (e) { setError(personalError(e)) }
    finally { setBusy(null) }
  }
  return <section className={`personal-activity${desktop ? ' activity-split grid grid-cols-[minmax(0,58fr)_minmax(0,42fr)] [align-items:start] gap-6' : ''}`} aria-label="보유 및 거래 내역">
    <div className="activity-history">
    <div className="activity-tabbar" role="tablist" aria-label="거래 내역 종류">{tabs.map((label, index) => <button key={label} ref={element => { buttons.current[index] = element }} id={`${id}-tab-${index}`} type="button" role="tab" aria-selected={activeTab === index} aria-controls={`${id}-panel-${index}`} tabIndex={activeTab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => navigate(event, index)}>{label}</button>)}</div>
    <section id={`${id}-panel-0`} role="tabpanel" aria-labelledby={`${id}-tab-0`} hidden={activeTab !== 0} tabIndex={0}>
      {desktop ? <CompactHoldings splits={splits} products={products} valuations={valuations} complete={holdingsComplete} summary={summary} onOpenChart={onOpenChart} /> : <>
      {valuations.items.length > 0 && <MobileHoldings splits={splits} valuations={valuations.items} products={products} onOpenChart={onOpenChart} />}
      {!valuations.loading && !valuations.error && !valuations.items.length && <HoldingEmpty>매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</HoldingEmpty>}
      <TradingPageControl data={valuations} />
      </>}
    </section>
    <section id={`${id}-panel-1`} role="tabpanel" aria-labelledby={`${id}-tab-1`} hidden={activeTab !== 1} tabIndex={0}>
      <div className="activity-order-filter">
        <select aria-label="주문 종목" value={orderHistory.productId} onChange={event => orderHistory.selectProduct(event.target.value)}>
          <option value="">전체 종목</option>
          {sortTradingProducts(products).map(product => <option key={product.id} value={product.id}>{personalAsset(product)?.name.ko ?? product.code}</option>)}
          {historicalProductIds.map(productId => <option key={productId} value={productId}>상품 {productId.slice(0, 8)}</option>)}
        </select>
      </div>
      {error && <p className="activity-error" role="alert">{error}</p>}
      {orderHistory.items.length + orderRemainders.length > 0 && <ul className="activity-records">{[...orderHistory.items, ...orderRemainders].sort((a, b) => recordTime(b) - recordTime(a)).map(order => {
        if ('adjustedAt' in order) return <RemainderRecord key={order.id} item={order} products={products} />
        const product = products.find(p => p.id === order.productId)
        const asset = product && personalAsset(product)
        const reasonNote = splitReasonNote(order.reason) ?? (order.reason === 'OPERATOR_CANCELLED' ? '운영자 취소' : null)
        return <OrderRecord key={order.id} icon={asset?.icon} name={asset?.name.ko ?? product?.code ?? order.productId}
          onOpenChart={asset && product ? () => onOpenChart(product.marketId) : undefined}
          side={order.side === 'BUY' ? 'BUY' : 'SELL'} method={order.type === 'market' ? '시장가' : order.reserved ? '예약' : '지정가'} createdAt={order.createdAt}
          currency={order.currency ?? product?.currency ?? ''} unit={product ? personalQuantityUnit(product) : ''} priceTick={product?.priceTick} quantityStep={product?.quantityStep}
          quantity={order.quantity} limitPrice={order.type === 'limit' ? order.limitPrice : null} inputAmount={order.inputAmount}
          filledAmount={order.type === 'market' ? () => <TradeAmount orderId={order.id} /> : undefined}
          filledQuantity={order.filledQuantity} remainingQuantity={order.remainingQuantity} cancelledQuantity={order.cancelledQuantity}
          status={order.status === 'filled' ? null : orderStatus(order).replace(' · ', ' ')} notes={<><ReservedCondition status={order.status} reserved={order.reserved} currency={order.currency ?? product?.currency ?? ''} priceTick={product?.priceTick} instrumentId={asset?.id} />{reasonNote && <small className="activity-split-note">{reasonNote}</small>}</>}
          cancelling={busy === order.id} cancelDisabled={busy !== null} onCancel={Number(order.remainingQuantity) > 0 ? () => { void cancel(order.id) } : undefined}
          onDetail={() => setReceipt(order.id)} />
      })}</ul>}
      {!orderHistory.loading && !orderHistory.error && !orderHistory.items.length && !orderRemainders.length && (orderHistory.productId
        ? <ActivityEmpty title="이 종목의 주문 내역이 없습니다." />
        : <ActivityEmpty title="주문 내역이 없습니다.">접수한 주문과 체결 결과를 여기에서 확인할 수 있어요.</ActivityEmpty>)}
      <TradingPageControl data={{ ...orderHistory, next: null }} />
      <OrderPager page={orderHistory.page} hasNext={orderHistory.hasNext} disabled={orderHistory.loading || !!orderHistory.error} onBack={orderHistory.back} onNext={orderHistory.more} />
    </section>
    </div>
    {desktop && arenaOpen && <aside className="activity-promo min-w-0"><ArenaPromo compact /></aside>}
    {receipt && <PersonalOrderTrades key={receipt} products={products} id={receipt} onClose={() => setReceipt(null)} />}
  </section>
}

const recordTime = (record: { createdAt: string } | { adjustedAt: string }) =>
  Date.parse('adjustedAt' in record ? record.adjustedAt : record.createdAt)

/** The remainder a split sold, in the order list. */
function RemainderRecord({ item, products }: { item: SplitAdjustment; products: Product[] }) {
  const product = products.find(p => p.marketId === item.marketId && p.currency === item.currency)
  return <li>
    <Asset marketId={item.marketId} instrumentId={item.instrumentId} product={product}>
      <span className="activity-order-direction"><CompactAmount value={item.remainderAmount} unit={item.currency} />{' '}<span className="activity-side" data-side="SELL">매도</span></span>{' '}<RecordTime value={item.adjustedAt} />
    </Asset>
    <div className="activity-record-value text-right wrap-anywhere">
      <div><CompactAmount value={item.remainderQuantity} quantityStep={product?.quantityStep ?? null} unit={personalQuantityUnit(item)} /></div>
      <small className="activity-split-note">{splitRemainderNote}</small>
      {item.realizedNet != null && <small>실현 손익 <CompactAmount value={item.realizedNet} unit={item.currency} profit /></small>}
    </div>
  </li>
}
