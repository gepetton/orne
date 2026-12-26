import { useState, type ReactNode } from 'react'
import { cancelPersonal, personalAsset, personalError, personalPath, personalQuantityUnit, instrumentName, orderStatus, sortTradingProducts, type Product, type Trade, type Receipt } from '../../lib/personal/api'
import { useOrderHistory } from '../../lib/personal/use-order-history'
import { useArenaRead } from '../../lib/arena/use-arena'
import { soldRemainder, splitReasonNote, splitRemainderNote, type SplitAdjustment } from '../../lib/trading/split'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { HomeAssetIcon } from '../market/HomeAssetIcon'
import { ActivityEmpty, OrderRecord, RecordTime } from '../../shared/trading/OrderRecord'
import { OrderHistoryPanel } from '../../shared/trading/OrderHistoryPanel'
import { noOrders, unknownInstrument } from '../../shared/trading/order-history-text'
import { ReservedCondition } from '../../shared/trading/ReservedCondition'
import { OrderPager, OrderRows, useOrderPages } from '../../shared/trading/order-pages'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { PersonalOrderTrades } from './PersonalTradeDetail'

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
/** The orders of the member. A phone shows them under its own tab; `ticket` puts those of the instrument on the chart in the order ticket. */
export function PersonalOrderHistory({ active = true, revision, refresh, products, splits, onOpenChart, pollMs, ticket }: {
  active?: boolean; revision: number; refresh: () => void; products: Product[]; splits: SplitAdjustment[]; onOpenChart?: (marketId: string) => void; pollMs?: number
  ticket?: { productId?: string; marketId?: string }
}) {
  const unknown = !!ticket && !ticket.productId
  const orderHistory = useOrderHistory(active && !unknown, revision, pollMs, ticket && (ticket.productId ?? ''))
  const pages = useOrderPages({ feed: orderHistory.productId, hasMore: orderHistory.hasMore, more: orderHistory.more, size: ticket ? undefined : 5 })
  const historicalProductIds = orderHistory.knownProductIds.filter(productId => !products.some(product => product.id === productId))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<string | null>(null)
  const selectedMarket = products.find(product => product.id === orderHistory.productId)?.marketId ?? ticket?.marketId
  // A remainder a split sold appears only among the orders, once those of its time have been read.
  const known = !orderHistory.reading || orderHistory.items.length > 0, last = orderHistory.items.at(-1)
  const orderRemainders = known ? splits.filter(soldRemainder).filter(item => (!orderHistory.productId || item.marketId === selectedMarket)
    && !(orderHistory.hasMore && last && recordTime(item) < recordTime(last))) : []
  const rows = [...orderHistory.items, ...orderRemainders].sort((a, b) => recordTime(b) - recordTime(a))
  async function cancel(orderId: string) {
    if (busy) return
    setBusy(orderId); setError('')
    try { await cancelPersonal(orderId); refresh() }
    catch (e) { setError(personalError(e)) }
    finally { setBusy(null) }
  }
  const list = <>
      {error && <p className="activity-error" role="alert">{error}</p>}
      <OrderRows pages={pages}>{rows.map(order => {
        if ('adjustedAt' in order) return <RemainderRecord key={order.id} item={order} products={products} />
        const product = products.find(p => p.id === order.productId)
        const asset = product && personalAsset(product)
        const reasonNote = splitReasonNote(order.reason) ?? (order.reason === 'OPERATOR_CANCELLED' ? '운영자 취소' : null)
        return <OrderRecord key={order.id} icon={asset?.icon} name={asset?.name.ko ?? product?.code ?? order.productId}
          onOpenChart={onOpenChart && asset && product ? () => onOpenChart(product.marketId) : undefined} ticket={!!ticket}
          side={order.side === 'BUY' ? 'BUY' : 'SELL'} method={order.type === 'market' ? '시장가' : order.reserved ? '예약' : '지정가'} createdAt={order.createdAt}
          currency={order.currency ?? product?.currency ?? ''} unit={product ? personalQuantityUnit(product) : ''} priceTick={product?.priceTick} quantityStep={product?.quantityStep}
          quantity={order.quantity} limitPrice={order.type === 'limit' ? order.limitPrice : null} inputAmount={order.inputAmount}
          filledAmount={order.type === 'market' ? () => <TradeAmount orderId={order.id} /> : undefined}
          filledQuantity={order.filledQuantity} remainingQuantity={order.remainingQuantity} cancelledQuantity={order.cancelledQuantity}
          status={order.status === 'filled' ? null : orderStatus(order).replace(' · ', ' ')} notes={<><ReservedCondition status={order.status} reserved={order.reserved} currency={order.currency ?? product?.currency ?? ''} priceTick={product?.priceTick} instrumentId={asset?.id} />{reasonNote && <small className="activity-split-note">{reasonNote}</small>}</>}
          cancelling={busy === order.id} cancelDisabled={busy !== null} onCancel={Number(order.remainingQuantity) > 0 ? () => { void cancel(order.id) } : undefined}
          onDetail={() => setReceipt(order.id)} />
      })}</OrderRows>
      {!orderHistory.reading && !orderHistory.error && !rows.length && (ticket
        ? orderHistory.settled && <ActivityEmpty title={noOrders} />
        : orderHistory.productId ? <ActivityEmpty title="이 종목의 주문 내역이 없습니다." />
        : <ActivityEmpty title="주문 내역이 없습니다.">접수한 주문과 체결 결과를 여기에서 확인할 수 있어요.</ActivityEmpty>)}
      {(orderHistory.error || orderHistory.reading && !rows.length) && <div ref={pages.noticeBox} className="flow-root flex-none"><TradingPageControl data={{ ...orderHistory, loading: orderHistory.reading, next: null }} /></div>}
  </>
  // Pages that have been read stay open while more are read; only going past them waits.
  const waiting = pages.page + 1 >= pages.count && (orderHistory.reading || !!orderHistory.error)
  return <>
    {ticket ? <OrderHistoryPanel pages={unknown ? undefined : pages} disabled={waiting}>{unknown ? <ActivityEmpty title={unknownInstrument} /> : list}</OrderHistoryPanel> : <>
      <div className="activity-order-filter">
        <select aria-label="주문 종목" value={orderHistory.productId} onChange={event => orderHistory.selectProduct(event.target.value)}>
          <option value="">전체 종목</option>
          {sortTradingProducts(products).map(product => <option key={product.id} value={product.id}>{personalAsset(product)?.name.ko ?? product.code}</option>)}
          {historicalProductIds.map(productId => <option key={productId} value={productId}>상품 {productId.slice(0, 8)}</option>)}
        </select>
      </div>
      {list}
      <OrderPager pages={pages} disabled={waiting} />
    </>}
    {receipt && <PersonalOrderTrades key={receipt} products={products} id={receipt} onClose={() => setReceipt(null)} />}
  </>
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
