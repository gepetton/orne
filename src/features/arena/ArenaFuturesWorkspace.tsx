import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { cancelArenaOrder, useArenaListPoll } from '../../lib/arena/arena-notices'
import { conditionalStatus } from '../../lib/arena/exit-orders'
import { ArenaOrderPages, type ArenaHistoryOrder } from './ArenaOrderPages'
import Decimal from 'decimal.js'
import type { ValuationExit } from '../../lib/arena/live-equity'
import { ArenaHoldingQuotes, ArenaHoldingValue } from './ArenaHoldingValue'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { TradingInstrumentIcon } from '../../shared/trading/TradingInstrumentIcon'
import { ArenaActivityTabs } from './ArenaActivityTabs'
import './arena-spot-receipt.css'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { HistoryRecord } from './ArenaTradingHistory'
import { hasNoRecords } from '../../lib/arena/history-display'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { MarketDataProvider } from '../../lib/market/context'
import { ArenaExitOrders, HistoryAttachment } from './ArenaExitOrders'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { arenaDate, type Account } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { statusLabel, tradingError, tradingPath } from '../../lib/arena/trading'
import { futuresEntrySourceIssue, futuresSide, type FuturesEntry, type FuturesLimit, type FuturesOrder, type FuturesPosition, type FuturesProduct } from '../../lib/arena/futures'
import { useFuturesCommand } from '../../lib/arena/use-futures-command'
import { isArenaFuturesOpeningProduct } from '../../lib/arena/product-universe'
import { instrumentName, sortTradingProducts, personalAsset } from '../../lib/personal/api'
import { ArenaFuturesTicket } from './ArenaFuturesTicket'
import { ArenaFuturesPosition } from './ArenaFuturesPosition'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'

export function ArenaFuturesWorkspace({ member, competitionId: id, account, buyingPowerLabel, performance, performanceIds, visibilityControl, revision, refresh, valuationExits }: { valuationExits?: ValuationExit[]; member: string; competitionId: string; account: Account; buyingPowerLabel: string; performance: ReactNode; performanceIds: string[]; visibilityControl: ReactNode; revision: number; refresh: () => void }) {
  const listPoll = useArenaListPoll()
  const products = useTradingPage<FuturesProduct>(id, 'leverage-products', revision)
  const { reload: reloadProducts, loading: loadingProducts } = products
  const waitingForQuotes = products.items.some(item => !item.tradingEnabled && item.configurationComplete &&
    item.executionInstrumentId?.startsWith('hyperliquid:') && !futuresEntrySourceIssue(item))
  useEffect(() => {
    if (!account.tradingEnabled || loadingProducts) return
    let retry: ReturnType<typeof setTimeout> | undefined
    function onVisibility() {
      clearTimeout(retry)
      if (!document.hidden) reloadProducts()
    }
    if (waitingForQuotes && !document.hidden) retry = setTimeout(reloadProducts, 30_000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { clearTimeout(retry); document.removeEventListener('visibilitychange', onVisibility) }
  }, [account.tradingEnabled, loadingProducts, waitingForQuotes, reloadProducts])
  const positions = useTradingPage<FuturesPosition>(id, 'leverage-positions', revision, false, listPoll)
  const [selection, setSelection] = useState(''), [detail, setDetail] = useState<{ marginId: string; label: string } | null>(null)
  const commands = useFuturesCommand(member, id, account.tradingEnabled, products.items, refresh)
  const catalog = products.items.filter(isArenaFuturesOpeningProduct)
  const matchedInstruments = new Set(catalog.filter(item => !futuresEntrySourceIssue(item)).map(item => item.instrumentId))
  const visibleProducts = sortTradingProducts(catalog.filter(item =>
    !futuresEntrySourceIssue(item) || !matchedInstruments.has(item.instrumentId)))
  const product = visibleProducts.find(p => p.id === selection)
    ?? visibleProducts.find(p => p.tradingEnabled && !futuresEntrySourceIssue(p)) ?? visibleProducts[0] ?? null
  const selectedRule = product?.id
  useEffect(() => {
    if (selectedRule) setSelection(selectedRule)
  }, [selectedRule])
  const orderAsset = product && personalAsset(product)
  const name = (rule: string, fallback = rule) => { const p = products.items.find(p => p.id === rule); return p ? instrumentName(p.instrumentId) : fallback }
  return <MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} marketDisplay="detail" includeKrw><section className="arena-terminal" aria-label="대회 선물 거래 화면">
    {commands.failed && <p role="alert">이전 주문 복구 정보를 읽지 못했습니다. 주문 내역을 확인하기 전에는 새 주문을 제출하지 마세요.</p>}
    {commands.error && <p role="alert">{commands.error}</p>}
    {commands.pending && <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><p>{commands.pending.label} · 수량 <CompactAmount value={commands.pending.body.quantity} unit="계약" quantityStep={null} />의 처리 결과를 확인해야 합니다.</p><button className="feature-button whitespace-nowrap" disabled={commands.busy} onClick={() => { if (commands.pending) void commands.send(commands.pending) }}>{commands.busy ? '확인 중' : '같은 선물 요청 확인·재시도'}</button></div>}
    <div className="terminal-workspace">
      <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={visibleProducts} selectedId={product?.id} onSelect={setSelection}
        futures note={item => !item.tradingEnabled || futuresEntrySourceIssue(item) ? '조회 전용' : `최대 ${item.maxLeverage}배`} empty={!products.loading && !products.error}>
        <TradingPageControl data={products} label="선물 상품 페이지" />
      </TradingInstrumentList></ErrorBoundary>
      <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트"><ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} sharedQuote /></ErrorBoundary></section>
      <ErrorBoundary message="주문 화면을 표시할 수 없습니다."><MarketDataProvider ids={orderAsset ? [orderAsset.id] : []} includeKrw>
        <div className="arena-order-column flex-col">
          <ArenaFuturesTicket key={`ticket:${product?.id ?? 'empty'}`}  member={member} id={id} product={product} buyingPowerLabel={buyingPowerLabel} enabled={account.tradingEnabled} commands={commands} />
        </div>
      </MarketDataProvider></ErrorBoundary>
    </div>
    <ArenaHoldingQuotes selectedId={orderAsset?.id} ids={[...performanceIds, ...products.items.filter(item => positions.items.some(p => p.productRuleId === item.id)).map(item => personalAsset(item)?.id ?? item.instrumentId)]}>
      <ArenaActivityTabs holdingsLabel="보유 포지션" performance={performance} visibilityControl={visibilityControl} orders={<ArenaOrderPages id={id} mode="futures" revision={revision}>{(history) => <FuturesActivity products={products.items} history={history} member={member} id={id} revision={revision} refresh={refresh} name={name} />}</ArenaOrderPages>}>
        <section aria-label="선물 보유 포지션">
          {positions.items.length > 0 &&
            <div className="activity-table-scroll overflow-x-auto"><table className="activity-table activity-holding-table w-full">
              <thead><tr><th>종목</th><th>평균 진입가</th><th>현재가</th><th title="현재가 × 보유 계약 수">포지션 규모</th><th title="현재가 기준 가격 손익 및 투입 증거금 대비 수익률">평가손익(수익률)</th><th><span className="sr-only">청산</span></th></tr></thead>
              <tbody>{positions.items.map(p => <FuturesHoldingRow key={p.marginId} competition={id} position={p}
                listed={products.items.find(item => item.id === p.productRuleId && item.currency === p.currency)}
                valuation={valuationExits?.find(v => v.kind === 'perpetual' && v.marginId === p.marginId && v.ruleId === p.productRuleId && v.currency === p.currency && v.exitSide === (p.side === 'short' ? 'buy' : 'sell') && new Decimal(v.quantity).eq(p.quantity))}
                catalogLoading={products.loading} chartId={orderAsset?.id} onClose={label => setDetail({ marginId: p.marginId, label })} />)}</tbody>
            </table></div>}
          {hasNoRecords(positions) && <div className="activity-empty flex-col"><strong>보유 선물 포지션이 없습니다.</strong></div>}
          <TradingPageControl data={positions} label="선물 포지션 페이지" />
        </section>
      </ArenaActivityTabs>
    </ArenaHoldingQuotes>
    {detail && <ArenaFuturesPosition key={detail.marginId} member={member} id={id} marginId={detail.marginId} label={detail.label} position={positions.items.find(p => p.marginId === detail.marginId) ?? null} positionsLoading={positions.loading || !!positions.error} enabled={account.tradingEnabled} revision={revision} commands={commands} onClose={() => setDetail(null)} />}
  </section></MarketDataProvider>
}
function FuturesHoldingRow({ competition, position: p, listed, catalogLoading, chartId, onClose, valuation }: {
  competition: string; position: FuturesPosition; valuation?: ValuationExit; listed?: FuturesProduct; catalogLoading: boolean; chartId?: string; onClose: (label: string) => void
}) {
  const held = useArenaRead<FuturesProduct>(!listed && !catalogLoading
    ? `${tradingPath(competition)}/leverage-positions/${encodeURIComponent(p.marginId)}/product` : null, true)
  const item = listed ?? (held.data?.id === p.productRuleId && held.data.currency === p.currency ? held.data : undefined)
  const instrumentId = item ? personalAsset(item)?.id ?? item.instrumentId : ''
  const label = item ? instrumentName(item.instrumentId) : '보유 포지션'
  const cells = <ArenaHoldingValue showPositionSize instrumentId={instrumentId} selected={instrumentId === chartId}
    settlementPrice={item && futuresEntrySourceIssue(item) ? valuation?.exitPrice ?? null : undefined}
    priceTick={item?.priceTick} currency={p.currency} quantity={p.quantity} short={p.side === 'short'}
    cost={p.entryNotional != null ? new Decimal(p.entryNotional) : new Decimal(p.quantity).mul(p.averageEntryPrice)}
    capital={p.contributedMargin != null ? new Decimal(p.contributedMargin) : null} />
  return <tr>
    <td><div className="activity-asset">{item && <TradingInstrumentIcon marketId={item.marketId} />}
      <span><strong>{label}</strong><small>{futuresSide(p.side)} <CompactAmount value={p.quantity} unit="계약" quantityStep={item?.quantityStep ?? null} /></small></span>
    </div></td>
    <td><CompactAmount value={p.averageEntryPrice} unit={p.currency} priceTick={item?.priceTick ?? null} /></td>
    {item && !listed && instrumentId !== chartId
      ? <MarketDataProvider ids={[instrumentId]} marketDisplay>{cells}</MarketDataProvider> : cells}
    <td><button type="button" className="activity-action" onClick={() => onClose(label)}>청산</button></td>
  </tr>
}
function FuturesActivity({ history, member, id, revision, refresh, name, products }: { products: FuturesProduct[]; history?: ArenaHistoryOrder[]; member: string; id: string; revision: number; refresh: () => void; name: (id: string) => string }) {
  const listPoll = useArenaListPoll()
  const markets = useTradingPage<FuturesOrder>(id, 'leverage-orders', revision, false, listPoll, !history)
  const limits = useTradingPage<FuturesLimit>(id, 'leverage-limit-orders', revision, true, listPoll, !history)
  const entries = useTradingPage<FuturesEntry>(id, 'leverage-entries', revision, false, listPoll, !history)
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('')
  const lock = useRef(false)
  async function cancel(order: string) {
    if (lock.current) return
    lock.current = true; setBusy(order); setError('')
    try { await cancelArenaOrder(id, 'leverage-limit', `${tradingPath(id)}/leverage-limit-orders/${encodeURIComponent(order)}/cancel`, order); refresh() }
    catch (e) { setError(tradingError(e)); limits.reload() }
    finally { lock.current = false; setBusy(null) }
  }
  const [selection, setSelection] = useState<string | null>(null)
  const linked = new Set(markets.items.map(o => o.entryId))
  const byEntry = new Map(entries.items.map(e => [e.id, e]))
  const legacyRows = [
    ...limits.items.map(o => ({ key: 'limit/' + o.id, order: o, entry: undefined, label: name(o.productRuleId), date: o.createdAt })),
    ...markets.items.map(o => ({ key: 'market/' + o.id, order: o, entry: o.entryId ? byEntry.get(o.entryId) : undefined, label: name(o.productRuleId), date: o.createdAt })),
    ...entries.items.filter(e => !linked.has(e.id)).map(e => ({ key: 'entry/' + e.id, order: e, entry: e, label: e.instrumentId ? instrumentName(e.instrumentId) : e.code, date: e.openedAt })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const rows = history?.map(h => {
    const order = { productRuleId: h.productRuleId, reason: null, id: h.orderId, side: h.direction, quantity: h.requestedQuantity, leverage: h.leverage,
      status: h.status, filledQuantity: h.filledQuantity, cancelledQuantity: h.cancelledQuantity, currency: h.currency,
      closedQuantity: h.closedQuantity, openedQuantity: h.openedQuantity, entryId: h.entryId,
      ...(h.type === 'limit' && h.limitPrice != null ? { limitPrice: h.limitPrice, remainingQuantity: h.remainingQuantity, reduceOnly: h.reduceOnly } : {}) }
    return { key: h.type + '/' + h.orderId, order, entry: undefined, label: instrumentName(h.instrumentId), date: h.createdAt }
  }) ?? legacyRows
  const selected = rows.find(row => row.key === selection)
  const order = selected?.order
  const missingEntry = order && 'entryId' in order && order.entryId && !selected?.entry ? order.entryId : null
  const entryQuery = useArenaRead<FuturesEntry>(missingEntry ? `${tradingPath(id)}/leverage-entries/${encodeURIComponent(missingEntry)}` : null, true)
  const source = history?.find(h => h.type + '/' + h.orderId === selection)
  const method = source && ({ direct_entry: '직접 진입', direct_exit: '직접 종료', conditional_exit: '조건 종료' } as Record<string, string>)[source.type]
  const entry = selected?.entry ?? entryQuery.data
  const filled = order && ('filledQuantity' in order ? order.filledQuantity : order.quantity)
  const hasFill = filled != null && Number(filled) > 0
  function productForOrder(order: { productRuleId?: string; code?: string; currency?: string }) {
    return products.find(p => (!order.currency || p.currency === order.currency) && (order.productRuleId ? p.id === order.productRuleId : p.code === order.code))
  }
  const selectedProduct = order && productForOrder(order)
  const contracts = (value: string) => <CompactAmount value={value} unit="계약" quantityStep={selectedProduct?.quantityStep ?? null} />
  const pages = [{ page: limits, label: '지정가 주문' }, { page: markets, label: '시장가 주문' }, { page: entries, label: '진입' }]
  return <section className="min-h-36" aria-label="선물 주문 내역" aria-busy={pages.some(({ page }) => page.loading)}>
    {error && <p role="alert">{error}</p>}
    <ArenaExitOrders products={products} showStandalone={!history} member={member} id={id} kind="leverage" name={name} parents={[...limits.items, ...markets.items]} marketIds={history ? history.filter(o => o.type === 'market').map(o => o.orderId) : markets.items.map(o => o.id)} revision={revision} refresh={refresh}>
      {(attached, triggered, empty, cancelCondition) => <>
        <ul className="activity-records">{rows.map(row => {
          const o = row.order
          const product = productForOrder(o)
          const condition = row.key.startsWith('conditional_exit/')
          return <HistoryRecord key={row.key} name={row.label} summary={<><CompactAmount value={o.quantity} unit="계약" quantityStep={product?.quantityStep ?? null} /> {futuresSide(o.side)}{o.leverage ? ` ${o.leverage}배` : ''}</>} date={row.date}>
            {'status' in o && o.status !== 'filled' && <small>{condition ? conditionalStatus(o.status) : statusLabel(o.status)}</small>}
            {history ? <HistoryAttachment id={id} mode="leverage" type={row.key.replace(/\/.*$/, '')} orderId={o.id} revision={revision} render={attached} /> : 'attachedExit' in o && attached(o.attachedExit)}
            {condition && 'status' in o && ['armed', 'triggered', 'mixed'].includes(o.status) && cancelCondition(o.id)}
            {'closedQuantity' in o && triggered(o.id)}
            {'limitPrice' in o && ['open', 'partially_filled'].includes(o.status) && <button className="activity-action" disabled={busy !== null} onClick={() => void cancel(o.id)}>{busy === o.id ? '취소 중' : '주문 취소'}</button>}
            <button className="activity-detail" onClick={() => setSelection(row.key)}>상세보기</button>
          </HistoryRecord>
        })}</ul>
        {!history && pages.map(({ page, label }) => <TradingPageControl key={label} data={page} label={label + ' 페이지'} />)}
        {empty && !rows.length && pages.every(({ page }) => hasNoRecords(page)) && <div className="activity-empty flex-col"><strong>주문 내역이 없습니다.</strong></div>}
      </>}
    </ArenaExitOrders>
    {selected && order && <FeatureDialog title={`${selected.label} ${futuresSide(order.side)}${order.leverage ? ` ${order.leverage}배` : ''} 상세`} onClose={() => setSelection(null)}>
      <div className="feature-dialog-content futures-receipt">
        <div className="spot-receipt-total"><span>{hasFill ? '체결 수량' : '주문 수량'}</span>
          <strong>{contracts(hasFill && filled ? filled : order.quantity)}</strong>
        </div>
        <dl className="spot-receipt-values">
          {'status' in order && <>
            <div><dt>주문 방식</dt><dd>{method ?? ('limitPrice' in order ? '지정가' : '시장가')}{order.status !== 'filled' && ' (' + (source?.type === 'conditional_exit' ? conditionalStatus(order.status) : statusLabel(order.status)) + ')'}</dd></div>
            {hasFill && !new Decimal(order.quantity).eq(order.filledQuantity) && <div><dt>주문 수량</dt><dd>{contracts(order.quantity)}</dd></div>}
            {Number(order.cancelledQuantity) > 0 && <div><dt>취소 수량</dt><dd>{contracts(order.cancelledQuantity)}</dd></div>}
          </>}
          {'limitPrice' in order && <>
            <div><dt>지정 가격</dt><dd><CompactAmount value={order.limitPrice} unit={order.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>
            {Number(order.remainingQuantity) > 0 && Number(order.filledQuantity) > 0 && <div><dt>대기 수량</dt><dd>{contracts(order.remainingQuantity ?? '0')}</dd></div>}
            {order.reduceOnly && <div><dt>주문 조건</dt><dd>포지션 축소 전용</dd></div>}
          </>}
          {'closedQuantity' in order && order.closedQuantity != null && Number(order.closedQuantity) > 0 && <>
            <div><dt>기존 {order.side === 'short' ? '롱' : order.side === 'long' ? '숏' : '—'} 종료</dt><dd>{contracts(order.closedQuantity)}</dd></div>
            {order.openedQuantity != null && Number(order.openedQuantity) > 0 && <div><dt>신규 {futuresSide(order.side)} 진입</dt><dd>{contracts(order.openedQuantity)}</dd></div>}
          </>}
          {'reason' in order && order.reason && <div><dt>처리 사유</dt><dd>{order.reason === 'LIQUIDITY_EXHAUSTED' ? '호가 수량 부족' : order.reason === 'PRICE_PROTECTION' ? '가격 보호' : order.reason}</dd></div>}
        </dl>
        {source?.type === 'conditional_exit' && <dl className="spot-receipt-values">
          {source.stopLoss && <div><dt>손절가</dt><dd><CompactAmount value={source.stopLoss} unit={source.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>}
          {source.takeProfit && <div><dt>익절가</dt><dd><CompactAmount value={source.takeProfit} unit={source.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>}
        </dl>}
        {entry && <dl className="spot-receipt-values futures-receipt-entry">
          <div><dt>진입 가격</dt><dd><CompactAmount value={entry.price} unit={entry.currency} priceTick={selectedProduct?.priceTick ?? null} /></dd></div>
          <div><dt>진입 증거금</dt><dd><CompactAmount value={entry.initialMargin} unit={entry.currency} /></dd></div>
          {Number(entry.openingFee) > 0 && <div><dt>진입 수수료</dt><dd><CompactAmount value={entry.openingFee} unit={entry.currency} /></dd></div>}
        </dl>}
        <dl className="spot-receipt-values"><div><dt>{'status' in order ? '주문 시각' : '진입 시각'}</dt><dd>{arenaDate(selected.date)}</dd></div></dl>
      {entryQuery.error && <p role="alert">{entryQuery.error} <button onClick={entryQuery.reload}>다시 확인</button></p>}
      </div>
    </FeatureDialog>}
  </section>
}
