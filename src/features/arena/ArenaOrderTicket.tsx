import { arenaSpotUnit, isArenaSellOnlyProduct } from '../../lib/arena/product-universe'
import { formatTradeQuantity } from '../../lib/trading-format'
import { executionFeeLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { limitPriceError, quantityError } from "../../lib/account/order-price-filters"
import { expiredFxQuote, readKrwBuyPreview } from '../../lib/arena/krw-buy-preview'
import { ArenaAutoFx } from './ArenaAutoFx'
import type { AutoFxEstimate } from '../../lib/arena/fx'
import { fxError } from '../../lib/arena/fx'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { memberApi } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { arenaDate, type Product } from '../../lib/arena/api'
import { clearPending, loadPending, savePending, submitOrder, tradingError, tradingPath, type PendingOrder, type SellPreview } from '../../lib/arena/trading'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { partialNoticeMs, placedNotice } from '../../lib/account/order-placed'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { OrderReviewDialog, OrderReviewValue, reviewQuantity } from '../../shared/trading/OrderReviewDialog'
import { OrderTicketEstimate, OrderTicketFacts } from '../../shared/trading/OrderTicketSummary'
import { instrumentName, personalAsset } from '../../lib/personal/api'
import { useToast, useToastWhen } from '../../shared/ui/Toast'
import { useArenaCommandConfirmed } from '../../lib/arena/arena-notices'
import { OrderMethodTabs, OrderSides, ReservedOrderFields } from '../../shared/trading/ReservedOrderFields'
import { ReservedFxNote } from '../../shared/trading/ReservedFxNote'
import type { TicketHistory } from '../../shared/trading/OrderHistoryPanel'
import { useReservedOrdersOpen } from '../../lib/site/reserved-orders'
import { orderQuantity } from '../../lib/trading/whole-quantity'
import { PriceInput } from '../../shared/trading/PriceInput'
import { QuantityInput } from '../../shared/trading/QuantityInput'
import { reservedConditionText } from '../../lib/trading/reserved-order'

type Review = { pending: PendingOrder; currency: string; unit: string; total?: string; filled?: string; unfilled?: string; asOf?: string; fx?: AutoFxEstimate | null; fxIssue?: string }
const Money = Decimal.clone({ precision: 120 })

/** The practice review with what only Arena knows before sending: the expected fill, the cash it takes and the exchange. */
function ArenaOrderReview({ review, product, busy, blocked, onClose, onSubmit, children }: {
  review: Review; product: Product; busy: boolean; blocked: boolean; onClose: () => void; onSubmit: () => void; children: ReactNode
}) {
  const { pending: { kind, body }, currency, unit, total, filled, unfilled, asOf } = review
  const limitPrice = kind === 'limit' ? body.limitPrice : undefined
  const notional = limitPrice === undefined ? null : new Money(limitPrice).mul(body.quantity)
  const hasFee = new Money(product.executionFeeRate).gt(0), fee = notional?.mul(product.executionFeeRate).toFixed()
  const quantity = (value: string) => formatTradeQuantity(value, product.quantityStep) + unit
  const partial = unfilled != null && new Money(unfilled).gt(0)
  return <OrderReviewDialog name={instrumentName(product.instrumentId)} size={reviewQuantity(formatTradeQuantity(body.quantity, product.quantityStep), unit)} exactSize={body.quantity}
    side={body.side} market={kind === 'market'} limitPrice={limitPrice && unitPriceLabel(limitPrice, currency, product.priceTick, product.instrumentId)} exactLimitPrice={limitPrice}
    condition={kind === 'limit' && body.watchPrice && body.watchDirection && reservedConditionText(body.watchDirection, unitPriceLabel(body.watchPrice, currency, product.priceTick, product.instrumentId))}
    values={(notional || hasFee || filled != null || total != null) && <>
      {filled != null && <OrderReviewValue label="예상 체결" exact={filled}>{quantity(filled)}</OrderReviewValue>}
      {partial && <OrderReviewValue label="미체결 예상" exact={unfilled}>{quantity(unfilled)}</OrderReviewValue>}
      {notional && <OrderReviewValue label="지정가 기준 금액" exact={notional.toFixed()}>{moneyLabel(notional.toFixed(), currency)}</OrderReviewValue>}
      {hasFee && <OrderReviewValue label={fee ? '예상 수수료' : '수수료율'} exact={fee}>{fee ? moneyLabel(fee, currency) : executionFeeLabel(product.executionFeeRate)}</OrderReviewValue>}
      {total != null && <OrderReviewValue label={`예상 ${body.side === 'buy' ? '필요 금액' : '수령액'}${hasFee ? ' (수수료 반영)' : ''}`} exact={total}>{moneyLabel(total, currency)}</OrderReviewValue>}
    </>} busy={busy} blocked={blocked} onClose={onClose} onSubmit={onSubmit}>
    {children}
    {(partial || asOf) && <p className="personal-order-review-note">{partial && '체결되지 않은 수량은 취소돼요. '}{asOf && `호가 기준 ${arenaDate(asOf)}`}</p>}
  </OrderReviewDialog>
}

/** `side` and `onPlaced` work as in the practice ticket: a followed starting direction, and a call once the server holds the order. */
export function ArenaOrderTicket({ member, competitionId, product, heldOnly, available, buyingPowerLabel, enabled, onChanged, onPlaced, side: requestedSide, reservedOrders = false, history }: {
  member: string; competitionId: string; product: Product | null; heldOnly: boolean; available: string | null; buyingPowerLabel: string; enabled: boolean
  onChanged: () => void; onPlaced?: () => void; side?: 'buy' | 'sell'
  /** This contest takes reserved orders; the site switch must be open as well. */
  reservedOrders?: boolean; history?: TicketHistory
}) {
  const [selectedSide, setSide] = useState<'buy' | 'sell'>(requestedSide ?? 'buy')
  const [followedSide, setFollowedSide] = useState(requestedSide)
  if (requestedSide !== followedSide) {
    setFollowedSide(requestedSide)
    if (requestedSide) setSide(requestedSide)
  }
  const reservedOpen = useReservedOrdersOpen(reservedOrders)
  const { method, type, selectOrderMethod, price, setPrice, watchPrice, setWatchPrice, watchUntouched, refillReserved, referencePrice, watchDirection } = useLimitPriceDraft(product, reservedOpen)
  const reserved = method === 'reserved'
  const sellOnly = heldOnly || (product !== null && isArenaSellOnlyProduct(product))
  const side = sellOnly ? 'sell' : selectedSide
  const [quantityDraft, setQuantity] = useState('1'), quantity = orderQuantity(quantityDraft, side === 'sell' ? available : null)
  const [restored] = useState(() => { try { return { pending: loadPending(member, competitionId), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPending] = useState<PendingOrder | null>(restored.pending), [draftReview, setReview] = useState<Review | null>(null)
  // The broken record cannot be resent; rereading the history and dropping it unlocks the ticket.
  const [broken, setBroken] = useState(restored.failed)
  const review = draftReview?.pending.body.productRuleId === product?.id ? draftReview : null
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [now, setNow] = useState(Date.now)
  const lock = useRef(false), alive = useRef(true)
  const [showToast] = useToast()
  useEffect(() => {
    const order = restored.pending
    if (!order) return
    showToast(`이전 ${order.body.side === 'buy' ? '매수' : '매도'} 주문(수량 ${formatTradeQuantity(order.body.quantity)})의 결과를 아직 확인하지 못했어요. 주문 버튼을 다시 눌러 주세요.`, 'info', 6000)
  }, [restored.pending, showToast])
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (!review) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [review])
  const activeProduct = useRef(product?.id)
  useLayoutEffect(() => {
    activeProduct.current = product?.id
  }, [product?.id])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  // One notice per order, whichever of the reply and the command notice arrives first.
  const announced = useRef(new Set<string>())
  const announce = (clientKey: string, message: string, duration?: number) => {
    if (announced.current.has(clientKey)) return
    announced.current.add(clientKey)
    showToast(message, 'info', duration)
    refillReserved()
    onPlaced?.()
  }
  // The committed-command notice settles a pending order without a resend; a send in flight checks it when it fails.
  const committed = useArenaCommandConfirmed(competitionId, pending?.body.clientKey, () => {
    if (lock.current || !current() || !pending) return
    try { clearPending(member, competitionId) } catch { /* nothing stored */ }
    setPending(null); setReview(null); onChanged()
    announce(pending.body.clientKey, '주문이 접수됐어요.')
  })
  const decimal = (v: string) => /^\d{1,30}(\.\d{1,18})?$/.test(v) && new Decimal(v).gt(0)
  const unit = product ? arenaSpotUnit(product) : ''
  const hasFee = !!product && new Decimal(product.executionFeeRate).gt(0)
  const notional = type === 'limit' && decimal(price) && decimal(quantity) ? new Decimal(price).mul(quantity).toFixed() : null
  const quantityIssue = product && decimal(quantity) ? quantityError(product, quantity, type, side === 'sell') : null
  const filtersError = product && type === 'limit' && decimal(price) && decimal(quantity) ? limitPriceError(product, price, quantity, side === 'sell', hasFee) : null
  const valid = !quantityIssue && !filtersError && product && enabled && decimal(quantity) && new Decimal(quantity).lte(product.maxQuantity)
    && (side === 'buy' || available != null && new Decimal(quantity).lte(available)) && (type === 'market' || decimal(price)) && (!reserved || watchDirection !== null)
  useToastWhen(quantityIssue)
  useToastWhen(filtersError)
  useToastWhen(error)
  useToastWhen(!enabled && '현재 신규 주문이 중단됐어요.', 'info')
  const productId = product?.id
  useEffect(() => {
    if (sellOnly && productId) showToast('이 종목은 신규 매수를 할 수 없어요. 보유 수량은 매도할 수 있어요.', 'info')
  }, [sellOnly, productId, showToast])
  useEffect(() => {
    if (restored.failed) showToast('이전 주문 정보를 읽지 못했어요. 주문 내역 다시 확인을 눌러 주세요.', 'error', 6000)
  }, [restored.failed, showToast])
  function recheck() {
    try { clearPending(member, competitionId) } catch { /* nothing left to drop */ }
    setBroken(false); onChanged()
    showToast('주문 내역을 새로 불러왔어요. 이전 주문은 주문 내역에서 볼 수 있어요.', 'info')
  }
  async function buyReview(order: PendingOrder, item: Product, unit: string): Promise<Review> {
    const { pending, preview, issue } = await readKrwBuyPreview(competitionId, order, item.currency)
    return {
      pending, currency: item.currency, unit, total: preview?.cashAmount,
      // What would fill now says nothing about an order that goes out later.
      ...(pending.kind === 'limit' && pending.body.watchPrice ? {} : { filled: preview?.estimatedFilledQuantity, unfilled: preview?.unfilledQuantity, asOf: preview?.sourceAt }),
      fx: pending.body.autoFx ? preview?.fx : null, fxIssue: issue,
    }
  }
  async function preview(event: FormEvent) {
    event.preventDefault()
    if (history?.open) return
    if (broken) { recheck(); return }
    if (pending) { void send(pending); return }
    if (!valid || !product || lock.current) return
    lock.current = true; setBusy(true); setError('')
    const base = { clientKey: crypto.randomUUID(), productRuleId: product.id, side, quantity, mode: 'simulation' as const }
    try {
      let next: Review
      if (type === 'limit') {
        const order: PendingOrder = { kind: 'limit', body: { ...base, timeInForce: 'GTC', limitPrice: price, ...(reserved && watchDirection ? { watchPrice, watchDirection } : {}) } }
        if (side === 'buy') {
          next = await buyReview(order, product, unit)
        } else {
          const total = new Decimal(quantity).mul(price).mul(new Decimal(1).minus(product.executionFeeRate)).toFixed()
          next = { pending: order, currency: product.currency, unit: unit, total }
        }
      } else {
        const body = { ...base, type: 'market' as const, timeInForce: 'IOC' as const }
        if (side === 'buy') {
          next = await buyReview({ kind: 'market', body }, product, unit)
        } else {
          const q = new URLSearchParams({ productRuleId: product.id, side, quantity })
          const p = await memberApi<SellPreview>(`${tradingPath(competitionId)}/spot-preview?${q}`)
          next = { pending: { kind: 'market', body }, currency: p.currency, unit, total: p.cashAmount, filled: p.estimatedFilledQuantity, unfilled: p.unfilledQuantity, asOf: p.sourceAt }
        }
      }
      if (current() && activeProduct.current === product.id) { setNow(Date.now()); setReview(next) }
    } catch (e) { if (current() && activeProduct.current === product.id) showToast(fxError(e) ?? tradingError(e)) }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  async function refreshFunding() {
    if (!review || review.pending.body.side !== 'buy' || !product || lock.current || pending || !enabled) return
    lock.current = true; setBusy(true); setError('')
    try {
      const order = structuredClone(review.pending)
      const next = await buyReview(order, product, review.unit)
      if (current() && activeProduct.current === product.id) { setNow(Date.now()); setReview(next) }
    } catch (e) {
      if (current() && activeProduct.current === product.id) setError(fxError(e) ?? tradingError(e))
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  async function send(order: PendingOrder) {
    if (lock.current || !current()) return
    if (!pending && (order.body.productRuleId !== activeProduct.current || reviewBlocked || (review?.fx && expiredFxQuote(review.fx.expiresAt)))) { setNow(Date.now()); return }
    if (!pending && !enabled) { setReview(null); showToast('계좌 상태를 확인한 후 주문해 주세요.'); return }
    const resend = !!pending
    lock.current = true; setBusy(true); setError('')
    // Without storage the retry still works in this tab; only a reload loses it.
    try { savePending(member, competitionId, order) } catch { /* kept in memory */ }
    setPending(order)
    const drop = () => { try { clearPending(member, competitionId) } catch { /* nothing stored */ } }
    try {
      const receipt = await sendUntilKnown(() => submitOrder(competitionId, order), resend, () => current() && !committed(order.body.clientKey))
      drop()
      if (current()) {
        setPending(null); setReview(null); onChanged()
        const notice = placedNotice(receipt.order, product?.id === order.body.productRuleId ? { quantityStep: product.quantityStep, unit } : null)
        announce(order.body.clientKey, notice.message, notice.settledInFull ? undefined : partialNoticeMs)
      }
    } catch (thrown) {
      if (committed(order.body.clientKey)) {
        drop()
        if (current()) { setPending(null); setReview(null); onChanged(); announce(order.body.clientKey, '주문이 접수됐어요.') }
        return
      }
      const { error: e, outcome } = orderFailure(thrown, resend)
      if (outcome === 'accepted') {
        drop()
        if (current()) { setPending(null); setReview(null); onChanged(); announce(order.body.clientKey, '이미 접수된 주문이에요. 주문 내역을 새로 불러왔어요.') }
        return
      }
      const fxIssue = fxError(e)
      const rejected = outcome === 'rejected'
      if (rejected) {
        drop()
        if (current()) {
          setPending(null)
          if (fxIssue && review && activeProduct.current === order.body.productRuleId && order.body.autoFx) {
            // Keep the review open: the FX issue is shown inside it and the order can go out without auto FX.
            const next = structuredClone(order)
            next.body.clientKey = crypto.randomUUID()
            delete next.body.autoFx
            setReview({ ...review, pending: next, fx: null, fxIssue })
            return
          }
        }
      }
      if (current()) {
        setReview(null)
        const message = fxIssue ?? tradingError(e, reservedOpen)
        showToast(rejected ? message : `${message} 주문 버튼을 다시 눌러 결과를 확인해 주세요.`)
      }
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  const entryDisabled = busy || !!pending || !product || !enabled || broken
  const reviewBlocked = !!review?.fxIssue || (sellOnly && review?.pending.body.side === 'buy')
  const fxExpired = !!review?.fx && expiredFxQuote(review.fx.expiresAt, now)
  const instrumentId = product ? personalAsset(product)?.id : undefined
  const size = <>
    <QuantityInput id="arena-quantity" describedBy={product && side === 'buy' && product.minNotional != null ? 'arena-ticket-facts arena-minimum-order' : 'arena-ticket-facts'} value={quantity} onChange={setQuantity} unit={unit} />
    {product && <OrderQuantityShortcuts product={product} type={type} quantity={quantity} setQuantity={setQuantity} available={side === 'sell' ? available ?? '0' : undefined} />}
  </>
  return <>
    <form className="terminal-ticket min-w-0 self-stretch" aria-label="대회 주문" onSubmit={preview}>
      <div className={`personal-order-scroll side-scroll${history?.open ? ' flex-none!' : ''}`}>
        <div className="terminal-ticket-heading"><h2>주문</h2></div>
        <OrderSides side={side} onChange={setSide} sellOnly={sellOnly} disabled={entryDisabled} history={history} />
        <OrderMethodTabs value={method} onChange={selectOrderMethod} reserved={reservedOpen} disabled={entryDisabled} history={history} />
        <fieldset disabled={entryDisabled} hidden={history?.open} className="m-0 min-w-0 border-0 p-0">
          {method === 'limit' && <PriceInput id="arena-price" currency={product?.currency} value={price} onChange={setPrice} />}
          {reserved && product && instrumentId ? <ReservedOrderFields side={side} currency={product.currency} priceTick={product.priceTick} referencePrice={referencePrice}
            watchPrice={watchPrice} setWatchPrice={setWatchPrice} watchUntouched={watchUntouched} orderPrice={price} setOrderPrice={setPrice}>{size}</ReservedOrderFields> : size}
          <OrderTicketFacts id="arena-ticket-facts" side={side}
            available={side === 'buy' ? buyingPowerLabel : available != null ? formatTradeQuantity(available, product?.quantityStep) + unit : '확인 중'} />
        </fieldset>
      </div>
      {history?.open ? history.panel : <OrderTicketEstimate minimumId="arena-minimum-order" minNotional={side === 'buy' ? product?.minNotional : null} currency={product?.currency} feeRate={product?.executionFeeRate} amount={notional} />}
      <button type="submit" hidden={history?.open} className="terminal-submit" data-side={pending?.body.side ?? side} disabled={!broken && (busy || (!pending && !valid))}>{broken ? '주문 내역 다시 확인' : busy ? '주문 확인 중' : `${(pending?.body.side ?? side) === 'buy' ? '매수' : '매도'} ${pending ? '주문 다시 보내기' : reserved ? '예약' : '주문'}`}</button>
    </form>
    {review && product && <ArenaOrderReview review={review} product={product} busy={busy} blocked={!pending && (reviewBlocked || fxExpired || !enabled)}
      onClose={() => setReview(null)} onSubmit={() => void send(pending ?? review.pending)}>
      {(review.fx || review.fxIssue) && <ArenaAutoFx estimate={review.fx} issue={review.fxIssue} expired={fxExpired} disabled={busy || !!pending || !enabled} onRefresh={refreshFunding} />}
      {review.fx && review.pending.kind === 'limit' && review.pending.body.watchPrice && <ReservedFxNote />}
    </ArenaOrderReview>}
  </>
}
