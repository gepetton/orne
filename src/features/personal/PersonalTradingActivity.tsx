import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { CompactAmount, HoldingQuote } from '../../shared/trading/HoldingAmount'
import Decimal from 'decimal.js'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { cancelPersonal, personalAsset, personalError, personalPath, personalQuantityUnit, instrumentName, orderStatus, sortTradingProducts, type Product, type Trade, type Order, type Receipt, type Valuation, type ValuationSummary } from '../../lib/personal/api'
import { usePersonalPage } from '../../lib/personal/use-personal'
import { useOrderHistory } from '../../lib/personal/use-order-history'
import { useArenaRead } from '../../lib/arena/use-arena'
import { practiceShareSnapshot } from '../../lib/asset-share'
import { HomeAssetIcon } from '../market/HomeAssetIcon'
import { ArenaPromo } from '../../shared/promotions/ArenaPromo'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import { ShareActions } from '../market/AssetShareActions'
import { PersonalOrderTrades, PersonalTradeDetail } from './PersonalTradeDetail'
import { PersonalExitEditor, PersonalExitList } from './PersonalExitPanel'
import { useActiveExits } from '../../lib/personal/exits'
import '../../shared/trading/trading-activity.css'

const tabs = ['보유 종목', '주문 내역', '체결 내역'] as const
const OrderMoney = Decimal.clone({ precision: 120 })
function MarketFillDirection({ orderId, children }: { orderId: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!anchor.current || seen) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setSeen(true)
    })
    observer.observe(anchor.current)
    return () => observer.disconnect()
  }, [seen])

  const { data: receipt } = useArenaRead<Receipt>(seen ? `${personalPath}/orders/${encodeURIComponent(orderId)}` : null, true)
  // A market IOC records one trade, including all the price levels filled in its execution.
  const tradeId = receipt?.tradeIds.length === 1 ? receipt.tradeIds[0] : undefined
  const { data: trade } = useArenaRead<Trade>(tradeId ? `${personalPath}/trades/${encodeURIComponent(tradeId)}` : null, true)

  return <span ref={anchor}>
    {trade && <><CompactAmount value={trade.notional} unit={trade.currency} />{' '}</>}
    {children}
  </span>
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
function Timestamp({ value }: { value: string }) {
  const date = new Date(value)
  return <time dateTime={value}>{date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })}<small>{date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour12: false })}</small></time>
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="activity-empty flex-col"><strong>{title}</strong><p>{children}</p></div>
}
export function PersonalPageControl({ data }: { data: { loading: boolean; error?: string; next: string | number | null; more: () => void; retry: () => void } }) {
  return <div className="activity-page-control">{data.loading && <div role="status" aria-label="내역을 불러오는 중" className="space-y-2 motion-safe:animate-pulse"><div aria-hidden="true" className="h-3 w-3/4 rounded bg-line/40" /><div aria-hidden="true" className="h-3 w-1/2 rounded bg-line/40" /></div>}{data.error ? <><p role="alert">{data.error}</p><button className="feature-button whitespace-nowrap" disabled={data.loading} onClick={data.retry}>다시 불러오기</button></> : data.next !== null && <button className="feature-button whitespace-nowrap" disabled={data.loading} onClick={data.more}>더 보기</button>}</div>
}
function HoldingValue({ currency, proceeds, krw }: { currency: string; proceeds?: string; krw?: string | null }) {
  if (currency !== 'USD' || krw == null) return <CompactAmount value={proceeds} unit={currency} />
  return <>
    <CompactAmount value={krw} unit="KRW" />
    {proceeds != null && <small><CompactAmount value={proceeds} unit="USD" /></small>}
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

function CompactHoldings({ valuations, products, complete, summary, onOpenChart }: { valuations: ReturnType<typeof usePersonalPage<Valuation>>; products: Product[]; complete: boolean; onOpenChart: (marketId: string) => void; summary?: ValuationSummary }) {
  const empty = complete && valuations.items.length === 0
  const returnPercent = summary?.netReturnPercent
  return <div className="activity-holdings">
    <div className="activity-summary-header flex-wrap">
      <dl className="activity-summary" aria-label="전체 보유 평가">
        <div><dt>총 평가금액</dt><dd><CompactAmount value={summary?.netProceedsKrw} unit="KRW" /></dd></div>
        <div><dt>평가손익</dt><dd>
          <CompactAmount value={summary?.unrealizedNetKrw} unit="KRW" profit />
          {summary?.unrealizedNetKrw != null && <span>(<CompactAmount value={returnPercent} unit="%" />)</span>}
        </dd></div>
      </dl>
      <ShareActions capture={summary && returnPercent != null ? () => practiceShareSnapshot(returnPercent, summary.evaluatedAt) : null} copyLabel="공유 문구 복사" />
    </div>
    {valuations.items.length > 0 && <div className="activity-table-scroll overflow-x-auto"><table className="activity-table activity-holding-table w-full">
      <caption className="sr-only">보유 종목별 평균 매입가, 현재가, 평가금액, 평가손익과 수익률</caption>
      <thead><tr><th scope="col">종목</th><th scope="col">내 평균</th><th scope="col">현재가</th><th scope="col">평가금액</th><th scope="col">평가손익(수익률)</th></tr></thead>
      <tbody className="activity-holding-rows" onClick={openHoldingFromCell}>{valuations.items.map(valuation => {
        const { position: p, value, reporting } = valuation
        const product = holdingProduct(valuation, products)
        return <tr key={p.marketId}>
          <td><Asset marketId={p.marketId} instrumentId={p.instrumentId} onOpenChart={onOpenChart}><CompactAmount value={p.quantity} unit={personalQuantityUnit(p)} quantityStep={product?.quantityStep ?? null} />{valuation.sellOnlyProduct && ' (매도 전용)'}</Asset></td>
          <td><CompactAmount value={p.averageEntryPrice} unit={p.currency} priceTick={product?.priceTick ?? null} /></td>
          <td><HoldingQuote instrumentId={p.instrumentId} currency={p.currency} priceTick={product?.priceTick} /></td>
          <td><HoldingValue currency={p.currency} proceeds={value?.netProceeds} krw={reporting?.netProceedsKrw} /></td>
          <td>{value?.unrealizedNet == null ? <CompactAmount value={value?.netReturnPercent} unit="%" /> : <>
            <CompactAmount value={value.unrealizedNet} unit={p.currency} profit />
            {value.netReturnPercent != null && <>(<CompactAmount value={value.netReturnPercent} unit="%" />)</>}
          </>}</td>
        </tr>
      })}</tbody>
    </table></div>}
    {empty && <Empty title="보유 종목이 없습니다.">매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</Empty>}
    <PersonalPageControl data={valuations} />
  </div>
}

/** Phone holdings read as a list: what it is and how much on the left, its value and profit on the right. */
function MobileHoldings({ valuations, products, onOpenChart }: { valuations: Valuation[]; products: Product[]; onOpenChart: (marketId: string) => void }) {
  return <ul className="mobile-holdings" aria-label="보유 종목별 수량과 평가 손익">{valuations.map(valuation => {
    const { position: p, value, reporting } = valuation
    const product = holdingProduct(valuation, products)
    const asset = personalAsset({ marketId: p.marketId })
    const name = asset?.name.ko ?? instrumentName(p.instrumentId)
    const unit = personalQuantityUnit(p)
    const step = product?.quantityStep ?? null
    const krwValue = p.currency === 'USD' && reporting?.netProceedsKrw != null
    const content = <>
      <HomeAssetIcon symbol={asset?.icon ?? 'market-index'} size={36} />
      <span className="mobile-holding-name min-w-0"><strong>{name}</strong><small>
        <CompactAmount value={p.quantity} unit={unit} quantityStep={step} />
        {Number(p.reservedQuantity) > 0 && <> · 예약 <CompactAmount value={p.reservedQuantity} unit={unit} quantityStep={step} /></>}
        {valuation.sellOnlyProduct && ' · 매도 전용'}
      </small></span>
      <span className="mobile-holding-value"><strong><CompactAmount value={krwValue ? reporting.netProceedsKrw : value?.netProceeds} unit={krwValue ? 'KRW' : p.currency} /></strong>
        {krwValue && value?.netProceeds != null && <small><CompactAmount value={value.netProceeds} unit="USD" /></small>}<small>
        <CompactAmount value={value?.unrealizedNet} unit={p.currency} profit />
        {value?.netReturnPercent != null && <> (<CompactAmount value={value.netReturnPercent} unit="%" />)</>}
      </small></span>
    </>
    return <li key={p.marketId}>{asset
      ? <button type="button" className="mobile-holding" aria-label={`${name} 차트 보기`} onClick={() => onOpenChart(p.marketId)}>{content}</button>
      : <div className="mobile-holding">{content}</div>}</li>
  })}</ul>
}

export function PersonalTradingActivity({ revision, refresh, products, valuations, desktop, summary, onOpenChart, pollMs = 15000 }: {
  revision: number; refresh: () => void; products: Product[]; valuations: ReturnType<typeof usePersonalPage<Valuation>>
  desktop: boolean; onOpenChart: (marketId: string) => void; summary?: ValuationSummary; pollMs?: number
}) {
  const arenaOpen = useSiteFeatures().arena
  const mobileOrders = usePersonalPage<Order>(desktop ? null : 'orders', revision, pollMs)
  const [tab, setTab] = useState(0)
  const lastTab = desktop ? 1 : tabs.length - 1
  const activeTab = Math.min(tab, lastTab)
  const orderHistory = useOrderHistory(desktop && activeTab === 1, revision, pollMs)
  const orders = desktop ? orderHistory : mobileOrders
  const historicalProductIds = orderHistory.knownProductIds.filter(productId => !products.some(product => product.id === productId))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<{ kind: 'order' | 'trade'; id: string } | null>(null)
  const exits = useActiveExits(revision)
  const [exitFor, setExitFor] = useState<Order | null>(null)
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
    <div className="activity-tabbar" role="tablist" aria-label="거래 내역 종류">{tabs.slice(0, lastTab + 1).map((label, index) => <button key={label} ref={element => { buttons.current[index] = element }} id={`${id}-tab-${index}`} type="button" role="tab" aria-selected={activeTab === index} aria-controls={`${id}-panel-${index}`} tabIndex={activeTab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => navigate(event, index)}>{label}</button>)}</div>
    <section id={`${id}-panel-0`} role="tabpanel" aria-labelledby={`${id}-tab-0`} hidden={activeTab !== 0} tabIndex={0}>
      <PersonalExitList exits={exits} products={products} onChanged={refresh} />
      {desktop ? <CompactHoldings products={products} valuations={valuations} complete={holdingsComplete} summary={summary} onOpenChart={onOpenChart} /> : <>
      {valuations.items.length > 0 && <MobileHoldings valuations={valuations.items} products={products} onOpenChart={onOpenChart} />}
      {!valuations.loading && !valuations.error && !valuations.items.length && <Empty title="보유 종목이 없습니다.">매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</Empty>}
      <PersonalPageControl data={valuations} />
      </>}
    </section>
    <section id={`${id}-panel-1`} role="tabpanel" aria-labelledby={`${id}-tab-1`} hidden={activeTab !== 1} tabIndex={0}>
      {desktop && <div className="activity-order-filter">
        <select aria-label="주문 종목" value={orderHistory.productId} onChange={event => orderHistory.selectProduct(event.target.value)}>
          <option value="">전체 종목</option>
          {sortTradingProducts(products).map(product => <option key={product.id} value={product.id}>{personalAsset(product)?.name.ko ?? product.code}</option>)}
          {historicalProductIds.map(productId => <option key={productId} value={productId}>상품 {productId.slice(0, 8)}</option>)}
        </select>
      </div>}
      {error && <p className="activity-error" role="alert">{error}</p>}
      {orders.items.length > 0 && (desktop ? <ul className="activity-records">{orders.items.map(order => {
        const product = products.find(p => p.id === order.productId)
        const currency = order.currency ?? product?.currency ?? ''
        const unit = product ? personalQuantityUnit(product) : ''
        const waiting = Number(order.remainingQuantity) > 0
        const filled = Number(order.filledQuantity) > 0
        const partial = filled && order.filledQuantity !== order.quantity
        const status = order.status === 'filled' ? null : orderStatus(order).replace(' · ', ' ')
        const side = order.side === 'BUY' ? '매수' : '매도'
        const orderAmount = order.inputAmount ?? (order.type === 'limit' && order.limitPrice != null
          ? new OrderMoney(order.limitPrice).mul(order.quantity).toFixed() : null)
        const sideLabel = <span className="activity-side" data-side={order.side}>{side}</span>
        const name = product ? personalAsset(product)?.name.ko ?? product.code : '주문'
        const exit = exits.items.find(item => item.orderId === order.id)
        const protectable = order.side === 'BUY' && (filled || waiting) && !exit
        return <li key={order.id}>
          <Asset marketId={product?.marketId} product={product} fallback={order.productId}>
            <span className="activity-order-direction">
              {order.type === 'market' && orderAmount == null && filled
                ? <MarketFillDirection orderId={order.id}>{sideLabel}</MarketFillDirection>
                : <>{orderAmount != null && currency && <><CompactAmount value={orderAmount} unit={currency} />{' '}</>}{sideLabel}</>}
            </span>{' '}{order.type === 'market' ? '시장가' : '지정가'}{' '}<Timestamp value={order.createdAt} />
          </Asset>
          <div className="activity-record-value text-right wrap-anywhere">
            <div>
              {order.type === 'limit' && <><span className="activity-order-price-label">주문가 </span><CompactAmount value={order.limitPrice} priceTick={product?.priceTick ?? null} unit={currency} />{' '}</>}
              <CompactAmount value={order.quantity} quantityStep={product?.quantityStep ?? null} unit={unit} />
            </div>
            {(status || waiting) && <small>{status && <span>{status}</span>}{waiting && <button className="activity-action" type="button" disabled={busy !== null} onClick={() => { void cancel(order.id) }}>{busy === order.id ? '취소 중' : '주문 취소'}</button>}</small>}
            {(partial || Number(order.cancelledQuantity) > 0) && <small>체결 <CompactAmount value={order.filledQuantity} quantityStep={product?.quantityStep ?? null} unit="" /> 대기 <CompactAmount value={order.remainingQuantity} quantityStep={product?.quantityStep ?? null} unit="" /> 취소 <CompactAmount value={order.cancelledQuantity} quantityStep={product?.quantityStep ?? null} unit="" /></small>}
            {order.inputAmount && <small>금액 상한 <CompactAmount value={order.inputAmount} unit={currency} /></small>}
            {exit && <small>손절·익절 {exit.status === 'armed' ? '감시 중' : '발동'}</small>}
            {protectable && <small><button className="activity-action" type="button" onClick={() => setExitFor(order)} aria-label={`${name} 매수에 손절·익절 설정`}>손절·익절</button></small>}
            {filled && <small><button className="activity-detail" type="button" onClick={() => setReceipt({ kind: 'order', id: order.id })} aria-label={`${name} ${side} 체결 상세`}>체결 상세 <span aria-hidden="true">›</span></button></small>}
          </div>
        </li>
      })}</ul> : <div className="activity-table-scroll overflow-x-auto"><table className="activity-table w-full"><caption className="sr-only">주문 접수 및 처리 내역 · 한국 시간</caption><thead><tr><th>종목 / 접수 시각</th><th>주문</th><th>주문가격</th><th>체결 수량</th><th>대기 / 취소 수량</th><th>상태</th><th><span className="sr-only">주문 취소</span></th></tr></thead><tbody>{orders.items.map(order => {
        const product = products.find(p => p.id === order.productId)
        const unit = product ? personalQuantityUnit(product) : ''
        return <tr key={order.id}>
          <td><Asset marketId={product?.marketId} product={product} fallback={order.productId} /><div className="activity-order-time text-(--terminal-muted)"><Timestamp value={order.createdAt} /></div></td>
          <td><strong className="activity-side" data-side={order.side}>{order.side === 'BUY' ? '매수' : '매도'}</strong><small>{order.type === 'market' ? '시장가' : '지정가'}</small></td>
          <td>{order.type === 'market' ? '시장가' : <CompactAmount value={order.limitPrice} priceTick={product?.priceTick ?? null} unit={order.currency ?? product?.currency ?? ''} />}{order.inputAmount && <small>금액 상한 <CompactAmount value={order.inputAmount} unit={order.currency ?? product?.currency ?? ''} /></small>}</td>
          <td><CompactAmount value={order.filledQuantity} quantityStep={product?.quantityStep ?? null} unit={unit} /><small>접수 <CompactAmount value={order.quantity} quantityStep={product?.quantityStep ?? null} unit={unit} /></small></td>
          <td><CompactAmount value={order.remainingQuantity} quantityStep={product?.quantityStep ?? null} unit={unit} /><small>취소 <CompactAmount value={order.cancelledQuantity} quantityStep={product?.quantityStep ?? null} unit={unit} /></small></td>
          <td><span className="activity-status inline-flex min-h-6.75 items-center" data-waiting={Number(order.remainingQuantity) > 0}>{orderStatus(order)}</span></td>
          <td>{Number(order.remainingQuantity) > 0 && <button className="activity-action" disabled={busy !== null} onClick={() => { void cancel(order.id) }}>{busy === order.id ? '취소 중' : '주문 취소'}</button>}</td>
        </tr>
      })}</tbody></table></div>)}
      {!orders.loading && !orders.error && !orders.items.length && (desktop && orderHistory.productId
        ? <div className="activity-empty flex-col"><strong>이 종목의 주문 내역이 없습니다.</strong></div>
        : <Empty title="주문 내역이 없습니다.">접수한 주문과 {desktop ? '체결 결과' : '진행 상태'}를 여기에서 확인할 수 있어요.</Empty>)}
      <PersonalPageControl data={desktop ? { ...orderHistory, next: null } : mobileOrders} />
      {desktop && (orderHistory.page > 1 || orderHistory.hasNext) && <nav className="activity-order-pages flex items-center justify-center gap-2 text-[12px]" aria-label="주문 내역 페이지">
        <button type="button" disabled={orderHistory.page === 1} onClick={orderHistory.back}>이전</button>
        <span aria-current="page" aria-live="polite">{orderHistory.page}<span className="sr-only"> 페이지</span></span>
        <button type="button" disabled={orderHistory.loading || !!orderHistory.error || !orderHistory.hasNext} onClick={orderHistory.more}>다음</button>
      </nav>}
    </section>
    {!desktop && <section id={`${id}-panel-2`} role="tabpanel" aria-labelledby={`${id}-tab-2`} hidden={activeTab !== 2} tabIndex={0}>
      <ErrorBoundary message="체결 내역을 표시할 수 없습니다."><TradeList revision={revision} pollMs={pollMs} products={products} onOpen={id => setReceipt({ kind: 'trade', id })} /></ErrorBoundary>
    </section>}
    </div>
    {desktop && arenaOpen && <aside className="activity-promo min-w-0"><ArenaPromo compact /></aside>}
    {receipt?.kind === 'order' && <PersonalOrderTrades key={receipt.id} products={products} id={receipt.id} onClose={() => setReceipt(null)} />}
    {exitFor && <PersonalExitEditor product={products.find(p => p.id === exitFor.productId)} orderId={exitFor.id} onClose={() => setExitFor(null)} onDone={() => { setExitFor(null); refresh() }} />}
    {receipt?.kind === 'trade' && <PersonalTradeDetail key={receipt.id} products={products} id={receipt.id} onClose={() => setReceipt(null)} />}
  </section>
}

function TradeList({ revision, pollMs, products, onOpen }: { revision: number; pollMs: number; products: Product[]; onOpen: (id: string) => void }) {
  const trades = usePersonalPage<Trade>('trades', revision, pollMs)
  return <>
      {trades.items.length > 0 && <div className="activity-table-scroll overflow-x-auto"><table className="activity-table w-full"><caption className="sr-only">체결 내역 · 한국 시간</caption><thead><tr><th>종목 / 체결 시각</th><th>방향</th><th>체결 수량</th><th>체결금액</th><th>수수료</th><th><span className="sr-only">체결 상세</span></th></tr></thead><tbody>{trades.items.map(trade => <tr key={trade.id}>
        <td><Asset marketId={trade.marketId} instrumentId={trade.instrumentId} /><div className="activity-order-time text-(--terminal-muted)"><Timestamp value={trade.executedAt} /></div></td>
        <td><strong className="activity-side" data-side={trade.side}>{trade.side === 'BUY' ? '매수' : '매도'}</strong></td>
        <td><CompactAmount value={trade.quantity} unit={personalQuantityUnit(trade)} quantityStep={products.find(p => p.marketId === trade.marketId && p.currency === trade.currency)?.quantityStep ?? null} /></td><td><CompactAmount value={trade.notional} unit={trade.currency} /></td><td><CompactAmount value={trade.fee} unit={trade.currency} /></td>
        <td><button className="activity-detail" onClick={() => onOpen(trade.id)} aria-label={`${instrumentName(trade.instrumentId)} ${trade.side === 'BUY' ? '매수' : '매도'} 체결 상세`}>상세 보기 <span aria-hidden="true">›</span></button></td>
      </tr>)}</tbody></table></div>}
      {!trades.loading && !trades.error && !trades.items.length && <Empty title="체결 내역이 없습니다.">
        체결된 거래의 금액과 수수료를 확인할 수 있어요.
      </Empty>}
      <PersonalPageControl data={trades} />
      <p className="activity-note">한국 시간 기준 · 상세에서 체결 가격과 당시 손익을 확인할 수 있어요.</p>
  </>
}
