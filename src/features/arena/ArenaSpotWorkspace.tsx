import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { cancelArenaOrder, useArenaListPoll } from '../../lib/arena/arena-notices'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { ArenaOrderPages, type ArenaHistoryOrder } from './ArenaOrderPages'
import { ArenaActivityTabs } from './ArenaActivityTabs'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { HistoryRecord } from './ArenaTradingHistory'
import { hasNoRecords, focusHoldingChart } from '../../lib/arena/history-display'
import { TradingInstrumentIcon } from '../../shared/trading/TradingInstrumentIcon'
import { ArenaHoldingQuotes, ArenaHoldingValue } from './ArenaHoldingValue'
import { useSpotCosts } from '../../lib/arena/use-spot-costs'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { MarketDataProvider } from '../../lib/market/context'
import { ArenaSpotExecutionDetail } from './ArenaSpotExecutionDetail'
import { ArenaExitOrders, HistoryAttachment } from './ArenaExitOrders'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { useRef, useState, type ReactNode } from 'react'
import { type Account, type Product } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { statusLabel, tradingError, tradingPath, type Execution, type IocReceipt, type LimitReceipt, type Position } from '../../lib/arena/trading'
import { isArenaOpeningProduct, isArenaSellOnlyProduct } from '../../lib/arena/product-universe'
import { useHeldSpotProduct } from '../../lib/arena/use-held-spot-product'
import { instrumentName, personalQuantityUnit, isEnergyTradingProduct, sortTradingProducts, personalAsset } from '../../lib/personal/api'
import { ArenaOrderTicket } from './ArenaOrderTicket'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'
import '../../shared/trading/trading-terminal.css'

export function ArenaSpotWorkspace({ member, competitionId: id, account, buyingPowerLabel, performance, performanceIds, visibilityControl, revision, refresh }: { member: string; competitionId: string; account: Account; buyingPowerLabel: string; performance: ReactNode; performanceIds: string[]; visibilityControl: ReactNode; revision: number; refresh: () => void }) {
  const listPoll = useArenaListPoll()
  const products = useTradingPage<Product>(id, 'spot-products', revision)
  const positions = useTradingPage<Position>(id, 'spot-positions', revision, false, listPoll)
  const costs = useSpotCosts(member, id, positions.items, revision)
  const [selection, setSelection] = useState('')
  const heldRuleIds = new Set(positions.items.filter(p => Number(p.quantity) > 0).map(p => p.productRuleId))
  const openingProducts = products.items.filter(isArenaOpeningProduct)
  const sellOnlyHoldings = products.items.filter(item => heldRuleIds.has(item.id) && isArenaSellOnlyProduct(item))
  const visibleProducts = sortTradingProducts([...openingProducts, ...sellOnlyHoldings.filter(isEnergyTradingProduct)])
  const selectedHolding = positions.items.find(p => p.productRuleId === selection && heldRuleIds.has(selection))
  const listed = selectedHolding && products.items.find(p => p.id === selectedHolding.productRuleId
    && p.instrumentId === selectedHolding.instrumentId && p.currency === selectedHolding.currency)
  const lookup = useHeldSpotProduct(id, listed ? undefined : selectedHolding)
  const product = selectedHolding ? listed ?? lookup.product ?? null : visibleProducts.find(p => p.id === selection) ?? visibleProducts[0] ?? null
  const orderAsset = product && personalAsset(product)
  const position = useArenaRead<Position>(product ? `${tradingPath(id)}/spot-positions/${encodeURIComponent(product.id)}` : null, true, revision, false, listPoll)
  const available = position.data?.availableQuantity ?? null
  return <MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} marketDisplay="detail" includeKrw><section className="arena-terminal" aria-label="대회 일반매매 거래 화면">
    <div className="terminal-workspace">
      <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={visibleProducts} selectedId={product?.id} onSelect={setSelection}
        note={item => isEnergyTradingProduct(item) ? '매도 전용' : undefined} empty={!products.loading && !products.error}>
        <TradingPageControl data={products} label="거래 상품 페이지" />
      </TradingInstrumentList></ErrorBoundary>
      <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트"><ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} sharedQuote /></ErrorBoundary></section>
      <ErrorBoundary message="주문 화면을 표시할 수 없습니다."><MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} includeKrw>
        <div className="arena-order-column flex-col">
          {position.error && <p role="alert">{position.error} <button onClick={position.reload}>매도 가능 수량 재확인</button></p>}
          {lookup.error && <p role="alert">{lookup.error} <button onClick={lookup.reload}>다시 확인</button></p>}
          <ArenaOrderTicket member={member} competitionId={id} product={product} heldOnly={!!lookup.product} available={available} buyingPowerLabel={buyingPowerLabel} enabled={account.tradingEnabled} onChanged={refresh} />
        </div>
      </MarketDataProvider></ErrorBoundary>
    </div>
    <ArenaHoldingQuotes selectedId={orderAsset?.id} ids={[...performanceIds, ...positions.items.map(p => p.instrumentId)]}>
      <ArenaActivityTabs holdingsLabel="보유 종목" performance={performance} visibilityControl={visibilityControl} orders={<ArenaOrderPages id={id} mode="spot" revision={revision}>{(history, firstPage) => <SpotActivity history={history} firstPage={firstPage} member={member} id={id} revision={revision} refresh={refresh} products={products.items} />}</ArenaOrderPages>}>
        <section aria-label="보유 종목">
          {positions.items.length > 0 && <div className="activity-table-scroll overflow-x-auto"><table className="activity-table activity-holding-table w-full">
            <thead><tr><th>종목</th><th>현재가</th><th title="현재가 기준 평가손익과 잔여 매입원가 대비 수익률">평가손익(수익률)</th><th>매도 예약</th><th>매도 가능</th></tr></thead>
            <tbody className="activity-holding-rows">{positions.items.map(p => {
              const item = products.items.find(item => item.id === p.productRuleId && item.instrumentId === p.instrumentId && item.currency === p.currency)
              const sellOnly = !item || !isArenaOpeningProduct(item)
              const canOpen = heldRuleIds.has(p.productRuleId)
              const unit = personalQuantityUnit({ marketId: item?.marketId ?? '', unit: p.unit })
              const basis = costs?.get(p.productRuleId + '/' + p.currency)
              const name = instrumentName(p.instrumentId)
              return <tr key={p.productRuleId} onClick={event => {
                if (!canOpen || window.getSelection()?.toString()) return
                setSelection(p.productRuleId)
                focusHoldingChart(event.currentTarget)
              }}>
                <td>{canOpen ? <button type="button" className="activity-asset" aria-label={`${name} ${sellOnly ? '매도' : '차트 보기'}`}>
                  {item && <TradingInstrumentIcon marketId={item.marketId} />}<span><strong>{name}</strong><small><CompactAmount value={p.quantity} unit={unit} quantityStep={item?.quantityStep ?? null} />{sellOnly && ' (매도 전용)'}</small></span>
                </button> : <span><strong>{name}</strong><small><CompactAmount value={p.quantity} unit={unit} quantityStep={item?.quantityStep ?? null} />{sellOnly && ' (매도 전용)'}</small></span>}</td>
                <ArenaHoldingValue instrumentId={p.instrumentId} currency={p.currency} selected={p.instrumentId === orderAsset?.id}
                  priceTick={item?.priceTick} quantity={p.quantity} cost={basis?.quantity.eq(p.quantity) ? basis.amount : undefined} /><td><CompactAmount value={p.reservedQuantity} unit={unit} quantityStep={item?.quantityStep ?? null} /></td><td><CompactAmount value={p.availableQuantity} unit={unit} quantityStep={item?.quantityStep ?? null} /></td>
              </tr>
            })}</tbody>
          </table></div>}
          {hasNoRecords(positions) && <div className="activity-empty flex-col"><strong>보유 종목이 없습니다.</strong></div>}
          <TradingPageControl data={positions} label="보유 종목 페이지" />
        </section>
      </ArenaActivityTabs>
    </ArenaHoldingQuotes>
  </section></MarketDataProvider>
}
function SpotActivity({ history, firstPage, member, id, revision, refresh, products }: { history?: ArenaHistoryOrder[]; firstPage?: boolean; member: string; id: string; revision: number; refresh: () => void; products: Product[] }) {
  const listPoll = useArenaListPoll()
  const markets = useTradingPage<IocReceipt>(id, 'spot-orders', revision, false, listPoll, !history)
  const limits = useTradingPage<LimitReceipt>(id, 'spot-limit-orders', revision, true, listPoll, !history)
  const executions = useTradingPage<Execution>(id, 'spot-executions', revision, false, listPoll, !history)
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('')
  const [selection, setSelection] = useState<{ id: string; kind: string } | null>(null)
  const lock = useRef(false)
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
  const executionIds = new Set(markets.items.map(order => order.executionId))
  const legacyRows = [
    ...limits.items.map(order => ({ id: order.id, kind: 'limit', order, executionId: null, name: name(order.productRuleId), date: order.createdAt, quantity: order.quantity })),
    ...markets.items.map(order => ({ id: order.id, kind: 'market', order, executionId: order.executionId, name: name(order.productRuleId), date: order.createdAt, quantity: order.requestedQuantity })),
    ...executions.items.filter(e => !executionIds.has(e.id)).map(order => ({ id: order.id, kind: 'execution', order, executionId: order.id, name: namesByCode.get(order.code) ?? order.code, date: order.executedAt, quantity: order.quantity })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const rows = history?.map(h => {
    const order = { id: h.orderId, productRuleId: h.productRuleId, side: h.side, status: h.status,
      filledQuantity: h.filledQuantity, cancelledQuantity: h.cancelledQuantity, currency: h.currency,
      ...(h.type === 'limit' && h.limitPrice != null ? { limitPrice: h.limitPrice, remainingQuantity: h.remainingQuantity } : {}) }
    return { id: h.orderId, kind: h.type, order, executionId: h.executionId, name: instrumentName(h.instrumentId), date: h.createdAt, quantity: h.requestedQuantity }
  }) ?? legacyRows
  const selected = rows.find(row => row.id === selection?.id && row.kind === selection.kind)
  const selectedOrder = selected?.order
  const selectedProduct = selectedOrder && ('productRuleId' in selectedOrder ? products.find(p => p.id === selectedOrder.productRuleId && p.currency === selectedOrder.currency) : products.find(p => p.code === selectedOrder.code && p.currency === selectedOrder.currency))
  const selectedSource = history?.find(h => h.orderId === selected?.id && h.type === selected.kind)
  const selectedUnit = selectedSource ? personalQuantityUnit(selectedSource) : selectedProduct ? personalQuantityUnit(selectedProduct) : ''
  const pages = [{ page: limits, label: '지정가 주문' }, { page: markets, label: '시장가 주문' }, { page: executions, label: '체결' }]
  return <section className="min-h-36" aria-label="주문 내역" aria-busy={pages.some(({ page }) => page.loading)}>
    {error && <p role="alert">{error}</p>}
    <ArenaExitOrders products={products} showStandalone={!history || firstPage} member={member} id={id} kind="spot" name={name} parents={[...limits.items, ...markets.items]} marketIds={history ? history.filter(o => o.type === 'market').map(o => o.orderId) : markets.items.map(o => o.id)} revision={revision} refresh={refresh}>
      {(attached, triggered, empty) => <>
        <ul className="activity-records">{rows.map(row => {
          const o = row.order
          const product = 'productRuleId' in o ? products.find(p => p.id === o.productRuleId && p.currency === o.currency) : products.find(p => p.code === o.code && p.currency === o.currency)
          const source = history?.find(h => h.orderId === row.id && h.type === row.kind)
          const unit = source ? personalQuantityUnit(source) : product ? personalQuantityUnit(product) : ''
          return <HistoryRecord key={row.kind + row.id} name={row.name} summary={<><CompactAmount value={row.quantity} unit={unit} quantityStep={product?.quantityStep ?? null} /> {side(o.side)}</>} date={row.date}>
            {'status' in o && o.status !== 'filled' && <small>{statusLabel(o.status)}</small>}
            {history ? <HistoryAttachment id={id} mode="spot" type={row.kind} orderId={o.id} revision={revision} render={attached} /> : 'attachedExit' in o && attached(o.attachedExit)}
            {row.kind === 'market' && triggered(row.id)}
            {'limitPrice' in o && ['open', 'partially_filled'].includes(o.status) && <button className="activity-action" disabled={busy !== null} onClick={() => void cancel(o.id)}>{busy === o.id ? '취소 중' : '주문 취소'}</button>}
            <button className="activity-detail" onClick={() => setSelection({ id: row.id, kind: row.kind })}>상세보기</button>
          </HistoryRecord>
        })}</ul>
        {!history && pages.map(({ page, label }) => <TradingPageControl key={label} data={page} label={label + ' 페이지'} />)}
        {empty && !rows.length && pages.every(({ page }) => hasNoRecords(page)) && <div className="activity-empty flex-col"><strong>주문 내역이 없습니다.</strong></div>}
      </>}
    </ArenaExitOrders>
    {selected && <FeatureDialog title={selected.name + ' ' + side(selected.order.side) + ' 상세'} onClose={() => setSelection(null)}>
      <div className="feature-dialog-content">
        {selected.executionId && <ArenaSpotExecutionDetail key={selected.executionId} competitionId={id} executionId={selected.executionId} product={selectedProduct} />}
        {'status' in selected.order && <dl className="spot-receipt-values">
          <div><dt>주문 방식</dt><dd>{'limitPrice' in selected.order ? '지정가' : '시장가'}</dd></div>
          {selected.order.status !== 'filled' && <div><dt>주문 상태</dt><dd>{statusLabel(selected.order.status)}</dd></div>}
          {'limitPrice' in selected.order && <div><dt>주문 가격</dt><dd><CompactAmount value={selected.order.limitPrice} unit={selected.order.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>}
          {(!selected.executionId || selected.order.status !== 'filled') && <div><dt>주문 수량</dt><dd><CompactAmount value={selected.quantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {!selected.executionId && <div><dt>체결 수량</dt><dd><CompactAmount value={selected.order.filledQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {'remainingQuantity' in selected.order && Number(selected.order.remainingQuantity) > 0 && <div><dt>대기 수량</dt><dd><CompactAmount value={selected.order.remainingQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {Number(selected.order.cancelledQuantity) > 0 && <div><dt>취소 수량</dt><dd><CompactAmount value={selected.order.cancelledQuantity} unit={selectedUnit} quantityStep={selectedProduct?.quantityStep ?? null} /></dd></div>}
          {'reason' in selected.order && selected.order.reason && <div><dt>처리 사유</dt><dd>{selected.order.reason === 'PRICE_PROTECTION' ? '가격 보호' : selected.order.reason === 'LIQUIDITY_EXHAUSTED' ? '호가 수량 부족' : selected.order.reason}</dd></div>}
        </dl>}
      </div>
    </FeatureDialog>}
  </section>
}
