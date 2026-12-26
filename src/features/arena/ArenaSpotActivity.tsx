import { cancelArenaOrder, useArenaListPoll } from '../../lib/arena/arena-notices'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { ActivityEmpty, OrderRecord } from '../../shared/trading/OrderRecord'
import { ReservedCondition } from '../../shared/trading/ReservedCondition'
import { unitPriceLabel } from '../../lib/currency'
import { type ArenaHistoryOrder, type EmptyOrders } from './ArenaOrderPages'
import { OrderRows, type OrderPages } from '../../shared/trading/order-pages'
import { noOrders } from '../../shared/trading/order-history-text'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { hasNoRecords } from '../../lib/arena/history-display'
import { ArenaSpotExecutionDetail } from './ArenaSpotExecutionDetail'
import { TradeReceiptHead } from '../../shared/trading/TradeReceiptHead'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Product } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { statusLabel, tradingError, tradingPath, type Execution, type ExecutionDetail, type IocReceipt, type LimitReceipt } from '../../lib/arena/trading'
import { arenaSpotUnit, isArenaOpeningProduct } from '../../lib/arena/product-universe'
import { instrumentName, personalAsset } from '../../lib/personal/api'
import { splitReasonNote } from '../../lib/trading/split'

const reasonLabel = (reason: string) => reason === 'PRICE_PROTECTION' ? '가격 보호' : reason === 'LIQUIDITY_EXHAUSTED' ? '호가 수량 부족' : reason

/** What a market order, or the closing valuation, came to; the order itself carries no amount. */
function ExecutionAmount({ id, executionId, onRead }: { id: string; executionId: string; onRead: (trade: ExecutionDetail) => void }) {
  const { data } = useArenaRead<ExecutionDetail>(`${tradingPath(id)}/spot-executions/${encodeURIComponent(executionId)}`, true)
  useEffect(() => { if (data) onRead(data) }, [data, onRead])
  return data && <><CompactAmount value={data.grossAmount} unit={data.currency} />{' '}</>
}

/** `rule` leaves the orders of one instrument, for the ticket; `empty` says what a page without one means. */
export function SpotActivity({ history, empty, pages: orderPages, rule, ticket = false, id, revision, refresh, products, onOpenChart }: { onOpenChart?: (rule: string) => void; history?: ArenaHistoryOrder[]; empty?: EmptyOrders; pages?: OrderPages; rule?: string; ticket?: boolean; id: string; revision: number; refresh: () => void; products: Product[] }) {
  const listPoll = useArenaListPoll()
  const markets = useTradingPage<IocReceipt>(id, 'spot-orders', revision, false, listPoll, !history)
  const limits = useTradingPage<LimitReceipt>(id, 'spot-limit-orders', revision, true, listPoll, !history)
  const executions = useTradingPage<Execution>(id, 'spot-executions', revision, false, listPoll, !history)
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('')
  const [selection, setSelection] = useState<{ id: string; kind: string } | null>(null)
  const lock = useRef(false)
  // A fill never changes, so the detail shows what its row already read.
  const [trades, setTrades] = useState<Record<string, ExecutionDetail>>({})
  const keepTrade = useCallback((trade: ExecutionDetail) => setTrades(current => current[trade.id] === trade ? current : { ...current, [trade.id]: trade }), [])
  async function cancel(orderId: string) {
    if (lock.current) return
    lock.current = true; setBusy(orderId); setError('')
    try { await cancelArenaOrder(id, 'spot-limit', `${tradingPath(id)}/spot-limit-orders/${encodeURIComponent(orderId)}/cancel`, orderId); refresh() }
    catch (e) { setError(tradingError(e)); limits.reload() }
    finally { lock.current = false; setBusy(null) }
  }
  const name = (rule: string) => { const p = products.find(p => p.id === rule); return p ? instrumentName(p.instrumentId) : rule }
  const namesByCode = new Map(products.map(product => [product.code, instrumentName(product.instrumentId)]))
  const side = (value?: string | null) => value?.toLowerCase() === 'buy' ? '매수' : value?.toLowerCase() === 'sell' ? '매도' : '—'
  const settled = (row: { kind: string; order: object }) => row.kind === 'end_settlement' || ('endSettlement' in row.order && row.order.endSettlement === true)
  const action = (row: { kind: string; order: { side?: string | null } }) => settled(row) ? '종료 평가' : side(row.order.side)
  const executionIds = new Set(markets.items.map(order => order.executionId))
  const legacyRows = [
    ...limits.items.map(order => ({ id: order.id, kind: 'limit', order, executionId: null, name: name(order.productRuleId), date: order.createdAt, quantity: order.quantity, split: splitReasonNote(order.cancelReason) })),
    ...markets.items.map(order => ({ id: order.id, kind: 'market', order, executionId: order.executionId, name: name(order.productRuleId), date: order.createdAt, quantity: order.requestedQuantity, split: null })),
    ...executions.items.filter(e => !executionIds.has(e.id)).map(order => ({ id: order.id, kind: 'execution', order, executionId: order.id, name: namesByCode.get(order.code) ?? order.code, date: order.executedAt, quantity: order.quantity, split: null })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const code = products.find(product => product.id === rule)?.code
  const rows = (history?.map(h => {
    const order = { id: h.orderId, productRuleId: h.productRuleId, side: h.side, status: h.status,
      filledQuantity: h.filledQuantity, cancelledQuantity: h.cancelledQuantity, currency: h.currency,
      ...(h.type === 'limit' && h.limitPrice != null ? { limitPrice: h.limitPrice, remainingQuantity: h.remainingQuantity, reserved: h.reserved } : {}) }
    return { id: h.orderId, kind: h.type, order, executionId: h.executionId, name: instrumentName(h.instrumentId), date: h.createdAt, quantity: h.requestedQuantity, split: splitReasonNote(h.reason) }
  }) ?? legacyRows).filter(({ order }) => !rule || ('productRuleId' in order ? order.productRuleId === rule : order.code === code))
  const selected = rows.find(row => row.id === selection?.id && row.kind === selection.kind)
  const selectedOrder = selected?.order
  const selectedProduct = selectedOrder && ('productRuleId' in selectedOrder ? products.find(p => p.id === selectedOrder.productRuleId && p.currency === selectedOrder.currency) : products.find(p => p.code === selectedOrder.code && p.currency === selectedOrder.currency))
  const selectedSource = history?.find(h => h.orderId === selected?.id && h.type === selected.kind)
  const selectedAsset = selectedProduct && personalAsset(selectedProduct)
  const selectedUnit = selectedSource ? arenaSpotUnit(selectedSource) : selectedProduct ? arenaSpotUnit(selectedProduct) : ''
  const pages = [{ page: limits, label: '지정가 주문' }, { page: markets, label: '시장가 주문' }, { page: executions, label: '체결' }]
  const found = history ? empty : pages.some(({ page }) => page.loading || page.error) ? undefined : pages.some(({ page }) => page.next !== null) ? 'read-on' : 'none'
  return <section className={ticket && history ? 'flex min-h-0 flex-1 flex-col' : 'min-h-36'} aria-label="주문 내역" aria-busy={pages.some(({ page }) => page.loading)}>
    {error && <p className="activity-error" role="alert">{error}</p>}
    <OrderRows pages={orderPages}>{rows.map(row => {
      const o = row.order
      const product = 'productRuleId' in o ? products.find(p => p.id === o.productRuleId && p.currency === o.currency) : products.find(p => p.code === o.code && p.currency === o.currency)
      const source = history?.find(h => h.orderId === row.id && h.type === row.kind)
      const unit = source ? arenaSpotUnit(source) : product ? arenaSpotUnit(product) : ''
      const ended = settled(row), openSide = o.side?.toUpperCase()
      const executionId = row.executionId
      const filledQuantity = 'filledQuantity' in o ? o.filledQuantity : row.quantity
      const waiting = 'remainingQuantity' in o && ['watching', 'open', 'partially_filled'].includes(o.status)
      const reserved = 'reserved' in o ? o.reserved : null
      const status = !('status' in o) || o.status === 'filled' ? null
        : o.status === 'partially_filled' ? `부분 체결 ${waiting && Number(o.remainingQuantity) > 0 ? '대기 중' : '잔량 취소'}` : reserved && o.status === 'expired' ? '대회 종료' : statusLabel(o.status)
      const reason = 'reason' in o && o.reason && Number(filledQuantity) === 0 ? reasonLabel(o.reason) : null
      const openDetail = () => setSelection({ id: row.id, kind: row.kind })
      return <OrderRecord key={row.kind + row.id} icon={product && personalAsset(product)?.icon} name={row.name}
        onOpenChart={onOpenChart && product && isArenaOpeningProduct(product) ? () => onOpenChart(product.id) : undefined}
        side={ended ? undefined : openSide === 'BUY' || openSide === 'SELL' ? openSide : undefined} label={action(row)}
        method={ended ? undefined : reserved ? '예약' : row.kind === 'limit' ? '지정가' : row.kind === 'market' ? '시장가' : undefined}
        createdAt={row.date} currency={o.currency} unit={unit} priceTick={product?.priceTick} quantityStep={product?.quantityStep}
        quantity={row.quantity} limitPrice={'limitPrice' in o ? o.limitPrice : null}
        filledAmount={executionId ? () => <ExecutionAmount id={id} executionId={executionId} onRead={keepTrade} /> : undefined}
        filledQuantity={filledQuantity} remainingQuantity={'remainingQuantity' in o ? o.remainingQuantity : '0'} cancelledQuantity={'cancelledQuantity' in o ? o.cancelledQuantity : '0'}
        status={status} notes={<>{'status' in o && <ReservedCondition status={o.status} reserved={reserved} currency={o.currency} priceTick={product?.priceTick} instrumentId={product?.instrumentId} />}{row.split && <small className="activity-split-note">{row.split}</small>}{reason && <small>{reason}</small>}</>}
        cancelling={busy === row.id} cancelDisabled={busy !== null} onCancel={waiting ? () => void cancel(row.id) : undefined}
        onDetail={openDetail} ticket={ticket} detail={ended && <small><button className="activity-detail" type="button" onClick={openDetail}>상세보기</button></small>} />
    })}</OrderRows>
    {!history && pages.map(({ page, label }) => <TradingPageControl key={label} data={page} label={label} />)}
    {!rows.length && (!rule ? pages.every(({ page }) => hasNoRecords(page)) && <ActivityEmpty title="주문 내역이 없습니다.">접수한 주문과 체결 결과를 여기에서 확인할 수 있어요.</ActivityEmpty>
      : found === 'read-on' ? <ActivityEmpty title="여기까지는 이 종목의 주문이 없어요.">{history ? '다음' : '더 보기'}에서 이어서 볼 수 있어요.</ActivityEmpty>
      : found && <ActivityEmpty title={noOrders} />)}
    {selected && <FeatureDialog title={selected.name + ' ' + action(selected) + ' 상세'} className="personal-receipt" onClose={() => setSelection(null)}>
      <div className="personal-receipt-body">
        {selected.executionId
          ? <ArenaSpotExecutionDetail key={selected.executionId} competitionId={id} executionId={selected.executionId} known={trades[selected.executionId]} product={selectedProduct} name={selected.name} label={action(selected)} icon={selectedAsset?.icon} />
          : <TradeReceiptHead icon={selectedAsset?.icon} name={selected.name} side={settled(selected) ? undefined : selected.order.side?.toUpperCase()} label={action(selected)} time={selected.date} />}
        {selected.split && <p className="personal-receipt-note">{selected.split}</p>}
        {'status' in selected.order && !settled(selected) && <div className="personal-receipt-holdings"><dl>
          <div className="personal-receipt-row"><dt>주문 방식</dt><dd>{'reserved' in selected.order && selected.order.reserved ? '예약' : 'limitPrice' in selected.order ? '지정가' : '시장가'}</dd></div>
          {'reserved' in selected.order && selected.order.reserved && <div className="personal-receipt-row"><dt>감시 가격</dt><dd>{unitPriceLabel(selected.order.reserved.watchPrice, selected.order.currency, selectedProduct?.priceTick, selectedProduct?.instrumentId)} {selected.order.reserved.watchDirection === 'at_or_above' ? '이상' : '이하'}</dd></div>}
          {selected.order.status !== 'filled' && <div className="personal-receipt-row"><dt>주문 상태</dt><dd>{'reserved' in selected.order && selected.order.reserved && selected.order.status === 'expired' ? '대회 종료' : statusLabel(selected.order.status)}</dd></div>}
          {'limitPrice' in selected.order && <div className="personal-receipt-row"><dt>주문 가격</dt><dd><CompactAmount value={selected.order.limitPrice} unit={selected.order.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>}
          {(!selected.executionId || selected.order.status !== 'filled') && <div className="personal-receipt-row"><dt>주문 수량</dt><dd><CompactAmount value={selected.quantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {!selected.executionId && <div className="personal-receipt-row"><dt>체결 수량</dt><dd><CompactAmount value={selected.order.filledQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {'remainingQuantity' in selected.order && Number(selected.order.remainingQuantity) > 0 && <div className="personal-receipt-row"><dt>대기 수량</dt><dd><CompactAmount value={selected.order.remainingQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {Number(selected.order.cancelledQuantity) > 0 && <div className="personal-receipt-row"><dt>취소 수량</dt><dd><CompactAmount value={selected.order.cancelledQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {'reason' in selected.order && selected.order.reason && <div className="personal-receipt-row"><dt>처리 사유</dt><dd>{reasonLabel(selected.order.reason)}</dd></div>}
        </dl></div>}
      </div>
      <button className="personal-receipt-close" type="button" onClick={() => setSelection(null)}>닫기</button>
    </FeatureDialog>}
  </section>
}
