import { currencyLabel, executionFeeLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { formatTradeQuantity } from '../../lib/trading-format'
import { limitPriceError, quantityError } from "../../lib/account/order-price-filters"
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { partialNoticeMs, placedNotice } from '../../lib/account/order-placed'
import { subscribePersonalNotices } from '../../lib/personal/private-socket'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { clearPending, isPersonalTradingProduct, personalAsset, personalError, personalQuantityUnit, readPending, savePending, submitPersonal, type OrderRequest, type Product } from '../../lib/personal/api'
import { OrderReviewDialog, OrderReviewValue, reviewQuantity } from '../../shared/trading/OrderReviewDialog'
import { OrderTicketEstimate, OrderTicketFacts } from '../../shared/trading/OrderTicketSummary'
import { useToast, useToastWhen } from '../../shared/ui/Toast'
import { OrderMethodTabs, ReservedOrderFields } from '../../shared/trading/ReservedOrderFields'
import { useReservedOrdersOpen } from '../../lib/site/reserved-orders'
import { reservedConditionText } from '../../lib/trading/reserved-order'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
type Review = { order: OrderRequest; product: Product; estimatedQuantity: string | undefined; notional: Decimal | null }

function PersonalOrderReview({ review, busy, onClose, onSubmit }: {
  review: Review; busy: boolean; onClose: () => void; onSubmit: () => void
}) {
  const { order, product, notional, estimatedQuantity } = review
  const name = personalAsset(product)?.name.ko ?? product.code
  const unit = personalQuantityUnit(product)
  const size = order.amount !== undefined
    ? `${moneyLabel(order.amount, product.currency)}까지`
    : reviewQuantity(formatTradeQuantity(order.quantity, product.quantityStep), unit)
  const feeRate = new Money(product.feeRate)
  const hasFee = feeRate.gt(0)
  return <OrderReviewDialog name={name} size={size} exactSize={order.amount ?? order.quantity} side={order.side} market={order.type === 'market'}
    limitPrice={order.limitPrice && unitPriceLabel(order.limitPrice, product.currency, product.priceTick, personalAsset(product)?.id)} exactLimitPrice={order.limitPrice}
    condition={order.watchPrice && order.watchDirection && reservedConditionText(order.watchDirection, unitPriceLabel(order.watchPrice, product.currency, product.priceTick, personalAsset(product)?.id))}
    values={(estimatedQuantity || notional || hasFee) && <>
      {estimatedQuantity && <OrderReviewValue label="접수 예상 수량" exact={estimatedQuantity}>{formatTradeQuantity(estimatedQuantity, product.quantityStep)}{unit}</OrderReviewValue>}
      {notional && <OrderReviewValue label="지정가 기준 금액" exact={notional.toFixed()}>{moneyLabel(notional.toFixed(), product.currency)}</OrderReviewValue>}
      {hasFee && <OrderReviewValue label={notional ? '예상 수수료' : '수수료율'} exact={notional?.mul(feeRate).toFixed()}>
        {notional ? moneyLabel(notional.mul(feeRate).toFixed(), product.currency) : executionFeeLabel(product.feeRate)}</OrderReviewValue>}
    </>} busy={busy} onClose={onClose} onSubmit={onSubmit}>
    {order.amount !== undefined && <p className="personal-order-review-note">{hasFee ? '수수료 포함 한도이며, 수량은' : '수량은'} 주문 조건에 따라 확정돼요.</p>}
  </OrderReviewDialog>
}

/**
 * `side` starts the ticket on that direction, and a later change (a sheet reopened from the other button) switches to it.
 * `onPlaced` runs once the server holds the order, so the phone sheet can close; refusals and unknown outcomes keep it open.
 */
export function PersonalOrderTicket({ member, product, sellOnlyHolding = false, available, availableBuyAmountKrw, onChanged, onPlaced, side: requestedSide }: {
  member: string; product: Product | null; sellOnlyHolding?: boolean; available: string; availableBuyAmountKrw?: string | null; onChanged: () => void; onPlaced?: () => void; side?: 'buy' | 'sell'
}) {
  const [selectedSide, setSide] = useState<'buy' | 'sell'>(requestedSide ?? 'buy')
  const [followedSide, setFollowedSide] = useState(requestedSide)
  if (requestedSide !== followedSide) {
    setFollowedSide(requestedSide)
    if (requestedSide) setSide(requestedSide)
  }
  const sellOnly = sellOnlyHolding || (product !== null && !isPersonalTradingProduct(product))
  const side = sellOnly ? 'sell' : selectedSide
  const reservedOpen = useReservedOrdersOpen()
  const { method, type, selectOrderMethod, price, setPrice, watchPrice, setWatchPrice, referencePrice, watchDirection } = useLimitPriceDraft(product, reservedOpen)
  const reserved = method === 'reserved'
  const [quantity, setQuantity] = useState('1')
  const [input, setInput] = useState<'quantity' | 'amount'>('quantity'), [amount, setAmount] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  // Another instrument starts with an empty amount: its currency and price differ.
  // Only the draft resets; an order awaiting its result stays (the ticket is not remounted).
  const [draftProduct, setDraftProduct] = useState(product?.id)
  if (draftProduct !== product?.id) {
    setDraftProduct(product?.id)
    setAmount('')
  }
  const [restored] = useState(() => { try { return { pending: readPending(member), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPendingState] = useState<OrderRequest | null>(restored.pending)
  // The broken record cannot be resent; rereading the history and dropping it unlocks the ticket.
  const [broken, setBroken] = useState(restored.failed)
  const [busy, setBusy] = useState(false)
  const [showToast] = useToast()
  const entryDisabled = busy || !!pending || !product || broken
  const lock = useRef(false), alive = useRef(true)
  const pendingRef = useRef(pending)
  const setPending = (order: OrderRequest | null) => { pendingRef.current = order; setPendingState(order) }
  const orderButton = useRef<HTMLButtonElement>(null)
  const reviewWasOpen = useRef(false)
  const reviewOpen = review !== null
  const pendingSide = pending ? (pending.side === 'buy' ? '매수' : '매도') : ''

  useEffect(() => {
    if (!restored.pending) return
    const order = restored.pending
    const size = order.amount !== undefined ? `금액 상한 ${order.amount}` : `수량 ${formatTradeQuantity(order.quantity)}`
    showToast(`이전 ${order.side === 'buy' ? '매수' : '매도'} 주문(${size})의 결과를 아직 확인하지 못했어요. 주문 버튼을 다시 눌러 주세요.`, 'info', 6000)
  }, [restored.pending, showToast])

  const changed = useRef(onChanged), placed = useRef(onPlaced)
  useEffect(() => { changed.current = onChanged; placed.current = onPlaced }, [onChanged, onPlaced])
  // One notice per order, whichever of the reply and the member channel arrives first.
  const announced = useRef(new Set<string>())
  const announce = useCallback((clientKey: string, message: string, duration?: number) => {
    if (announced.current.has(clientKey)) return
    announced.current.add(clientKey)
    showToast(message, 'info', duration)
    placed.current?.()
  }, [showToast])
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // The server pushes the committed order over the member channel; its key settles an unknown outcome.
  useEffect(() => subscribePersonalNotices((notice, data) => {
    const key = data && typeof data === 'object' ? (data as { clientKey?: unknown }).clientKey : undefined
    if ((notice !== 'order' && notice !== 'fill') || !key || key !== pendingRef.current?.clientKey) return
    try { clearPending(member) } catch { /* the record goes with the tab */ }
    pendingRef.current = null; setPendingState(null)
    // A request in flight reports its own result with the filled quantity.
    if (!lock.current) announce(String(key), '주문이 접수됐어요.')
    changed.current()
  }), [member, announce])

  useEffect(() => {
    if (reviewWasOpen.current && !reviewOpen) {
      orderButton.current?.focus({ preventScroll: !pending })
    }
    reviewWasOpen.current = reviewOpen
  }, [reviewOpen, pending])

  const decimal = (value: string) => decimalInput.test(value) && new Money(value).gt(0)
  const amountOrder = side === 'buy' && input === 'amount'
  const availableBuyAmount = availableBuyAmountKrw == null ? '—'
    : moneyLabel(availableBuyAmountKrw, 'KRW', true)
  const minimumNotional = side === 'buy' ? product?.minNotional : null
  const inputDescription = product && (minimumNotional != null ? 'personal-input-hint personal-minimum-order' : 'personal-input-hint')
  const unit = product ? personalQuantityUnit(product) : ''
  const currency = currencyLabel(product?.currency)
  const feeRate = product ? new Money(product.feeRate) : null
  const hasFee = feeRate !== null && feeRate.gt(0)
  const limitQuantity = amountOrder && product && type === 'limit' && decimal(amount) && decimal(price)
    ? new Money(amount).div(new Money(price).mul(new Money(1).plus(product.feeRate)).mul(product.quantityStep)).floor().mul(product.quantityStep) : null
  const quantityValid = product && decimal(quantity) && new Money(quantity).mod(product.quantityStep).isZero() && new Money(quantity).lte(product.maxQuantity)
    && (side === 'buy' || new Money(quantity).lte(available))
  const quantityIssue = product && (amountOrder ? !!limitQuantity?.gt(0) : decimal(quantity)) ? quantityError(product, limitQuantity?.toFixed() ?? quantity, type, side === 'sell') : null
  const filtersError = product && type === 'limit' && decimal(price) && (amountOrder ? !!limitQuantity?.gt(0) : decimal(quantity)) ? limitPriceError(product, price, limitQuantity?.toFixed() ?? quantity, side === 'sell', hasFee) : null
  const valid = !quantityIssue && !filtersError && product && (amountOrder ? decimal(amount) && (type === 'market' || !!limitQuantity?.gt(0) && limitQuantity.lte(product.maxQuantity)) : quantityValid)
    && (type === 'market' || decimal(price)) && (!reserved || watchDirection !== null)
  const estimate = valid && type === 'limit' ? (limitQuantity ?? new Money(quantity)).mul(price) : null
  useToastWhen(quantityIssue)
  useToastWhen(filtersError)
  const productId = product?.id
  useEffect(() => {
    if (sellOnly && productId) showToast('신규 매수는 상장 주식·ETF·OpenAI 추종 상품만 가능해요. 보유 수량은 매도할 수 있어요.', 'info')
  }, [sellOnly, productId, showToast])
  useEffect(() => {
    if (restored.failed) showToast('이전 주문 정보를 읽지 못했어요. 주문 내역 다시 확인을 눌러 주세요.', 'error', 6000)
  }, [restored.failed, showToast])
  function recheck() {
    try { clearPending(member) } catch { /* nothing left to drop */ }
    setBroken(false); onChanged()
    showToast('주문 내역을 새로 불러왔어요. 이전 주문은 주문 내역에서 볼 수 있어요.', 'info')
  }

  function preview(event: FormEvent) {
    event.preventDefault()
    if (broken) { recheck(); return }
    if (pending) { void send(pending); return }
    if (entryDisabled || !valid || !product) return
    setReview({
      product: { ...product }, notional: estimate, estimatedQuantity: limitQuantity?.toFixed(),
      order: { clientKey: crypto.randomUUID(), productId: product.id, side, type, timeInForce: type === 'market' ? 'IOC' : 'GTC', mode: 'simulation', ...(amountOrder ? { amount } : { quantity }), ...(type === 'limit' ? { limitPrice: price } : {}), ...(reserved && watchDirection ? { watchPrice, watchDirection } : {}) },
    })
  }
  async function send(order: OrderRequest) {
    if (lock.current) return
    if (!pending && order.side === 'sell' && (order.productId !== product?.id || !order.quantity || new Money(order.quantity).gt(available))) {
      // Holdings moved since the review: reread them so the next press uses the current amount.
      setReview(null); showToast('매도 가능 수량이 바뀌었어요. 보유 수량을 새로 불러왔어요.'); onChanged()
      return
    }
    const resend = !!pending
    lock.current = true; setBusy(true)
    // Keep the exact body before sending. A lost response must reuse this clientKey. Without storage
    // the retry still works in this tab; only a reload loses it.
    try { savePending(member, order) } catch { /* kept in memory */ }
    setPending(order)
    const drop = () => { try { clearPending(member) } catch { /* nothing stored */ } setPending(null) }
    try {
      const receipt = await sendUntilKnown(() => submitPersonal(order), resend, () => alive.current)
      drop(); setReview(null); onChanged()
      const notice = placedNotice(receipt.order, product?.id === order.productId ? { quantityStep: product.quantityStep, unit: personalQuantityUnit(product) } : null)
      announce(order.clientKey, notice.message, notice.settledInFull ? undefined : partialNoticeMs)
    } catch (thrown) {
      setReview(null)
      // The member channel may already have settled it while the request was out.
      if (pendingRef.current?.clientKey !== order.clientKey) { announce(order.clientKey, '주문이 접수됐어요.'); return }
      const { error, outcome } = orderFailure(thrown, resend)
      if (outcome === 'accepted') { drop(); onChanged(); announce(order.clientKey, '이미 접수된 주문이에요. 주문 내역을 새로 불러왔어요.'); return }
      if (outcome === 'rejected') { drop(); showToast(personalError(error, reservedOpen)); return }
      showToast(`${personalError(error, reservedOpen)} 주문 버튼을 다시 눌러 결과를 확인해 주세요.`)
    } finally { lock.current = false; if (alive.current) setBusy(false) }
  }
  const instrumentId = product ? personalAsset(product)?.id : undefined
  const size = <>
    {side === 'buy' && <div className="terminal-order-sides terminal-input-mode [background:var(--ob-feature-well)]" role="group" aria-label="매수 입력 방식">{(['quantity', 'amount'] as const).map(value => <button key={value} type="button" aria-pressed={input === value} onClick={() => setInput(value)}>{value === 'quantity' ? '수량으로' : '금액으로'}</button>)}</div>}
    {amountOrder ? <>
      <label className="terminal-quantity-label block" htmlFor="personal-amount">매수 금액 ({hasFee && '수수료 포함 · '}{currency})</label>
      <div className="terminal-quantity"><input id="personal-amount" inputMode="decimal" aria-describedby={inputDescription ?? undefined} value={amount} onChange={e => setAmount(e.target.value)} /><span>{currency}</span></div>
    </> : <>
      <label className="terminal-quantity-label block" htmlFor="personal-quantity">수량</label>
      <div className="terminal-quantity"><input id="personal-quantity" inputMode="decimal" aria-describedby={inputDescription ?? undefined} value={quantity} onChange={e => setQuantity(e.target.value)} /><span>{unit}</span></div>
      {product && <OrderQuantityShortcuts product={product} type={type} quantity={quantity} setQuantity={setQuantity} available={side === 'sell' ? available : undefined} />}
    </>}
  </>
  return <>
    <form className="terminal-ticket min-w-0 self-stretch" aria-label="개인 모의매매 주문" onSubmit={preview}>
      <div className="personal-order-scroll">
        <div className="terminal-ticket-heading"><h2>주문</h2></div>
        <fieldset disabled={entryDisabled} className="m-0 min-w-0 border-0 p-0">
          <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(value => <button key={value} type="button" data-side={value} disabled={sellOnly && value === 'buy'} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'buy' ? '매수' : '매도'}</button>)}</div>
          <OrderMethodTabs value={method} onChange={selectOrderMethod} reserved={reservedOpen} />
          {method === 'limit' && <><label className="terminal-quantity-label block" htmlFor="personal-limit">주문가격 ({currencyLabel(product?.currency)})</label><div className="terminal-quantity"><input id="personal-limit" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></div></>}
          {reserved && product && instrumentId ? <ReservedOrderFields side={side} currency={product.currency} priceTick={product.priceTick} instrumentId={instrumentId} referencePrice={referencePrice}
            watchPrice={watchPrice} setWatchPrice={setWatchPrice} orderPrice={price} setOrderPrice={setPrice}>{size}</ReservedOrderFields> : size}
          {product && <OrderTicketFacts id="personal-input-hint" step={amountOrder ? undefined : product.quantityStep} unit={unit} side={side}
            available={side === 'sell' ? formatTradeQuantity(available, product.quantityStep) + unit : availableBuyAmountKrw === undefined ? undefined : availableBuyAmount}
            exactAvailable={side === 'buy' ? availableBuyAmountKrw ?? undefined : undefined}>
            {side === 'buy' && <div><dt>총 보유 한도</dt><dd>1억 원</dd></div>}
          </OrderTicketFacts>}
        </fieldset>
      </div>
      <OrderTicketEstimate minimumId="personal-minimum-order" minNotional={minimumNotional} currency={product?.currency} feeRate={product?.feeRate} amount={estimate?.toFixed() ?? null}>
        {estimate && limitQuantity && <div><dt>예상 수량</dt><dd title={limitQuantity.toFixed()}>{formatTradeQuantity(limitQuantity.toFixed(), product?.quantityStep)}{unit}</dd></div>}
      </OrderTicketEstimate>
      <button ref={orderButton} className="terminal-submit" data-side={pending?.side ?? side} disabled={broken ? false : pending ? busy : entryDisabled || !valid} type="submit">
        {broken ? '주문 내역 다시 확인' : pending ? busy ? '주문 확인 중' : `${pendingSide} 주문 다시 보내기` : `${side === 'buy' ? '매수' : '매도'} ${reserved ? '예약' : '주문'}`}
      </button>
    </form>
    {review && <PersonalOrderReview review={review} busy={busy}
      onClose={() => { if (!busy) setReview(null) }} onSubmit={() => { void send(pending ?? review.order) }} />}
  </>
}
