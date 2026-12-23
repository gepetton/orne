import { currencyLabel, executionFeeLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { formatTradeQuantity } from '../../lib/trading-format'
import { limitPriceError, quantityError } from "../../lib/account/order-price-filters"
import { useEffect, useRef, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { subscribePersonalNotices } from '../../lib/personal/private-socket'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { clearPending, isPersonalTradingProduct, personalAsset, personalError, personalQuantityUnit, readPending, savePending, submitPersonal, type OrderRequest, type Product } from '../../lib/personal/api'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToast, useToastWhen } from '../../shared/ui/Toast'
import { exitPriceError, exitPrices } from '../../lib/personal/exits'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
type Review = { order: OrderRequest; product: Product; estimatedQuantity: string | undefined; notional: Decimal | null }

function PersonalOrderReview({ review, busy, onClose, onSubmit }: {
  review: Review; busy: boolean; onClose: () => void; onSubmit: () => void
}) {
  const { order, product, notional, estimatedQuantity } = review
  const name = personalAsset(product)?.name.ko ?? product.code
  const unit = personalQuantityUnit(product)
  const side = order.side === 'buy' ? '매수' : '매도'
  const method = order.type === 'market' ? '시장가로 ' : ''
  const size = order.amount !== undefined
    ? `${moneyLabel(order.amount, product.currency)}까지`
    : `${formatTradeQuantity(order.quantity, product.quantityStep)}${unit}${unit === '주' ? '를' : unit === '계약' ? '을' : ''}`
  const feeRate = new Money(product.feeRate)
  const hasFee = feeRate.gt(0)
  return <FeatureDialog title={<>{name} <span title={order.amount ?? order.quantity}>{size}</span> {method}{side}할까요?</>} variant="confirmation" className="personal-order-review" dismissible={!busy} onClose={onClose}>
    <div className="personal-order-review-body">
      {order.limitPrice && <p className="personal-order-review-summary wrap-anywhere">지정가 <strong title={order.limitPrice}>{unitPriceLabel(order.limitPrice, product.currency, product.priceTick, personalAsset(product)?.id)}</strong></p>}
      {(estimatedQuantity || notional || hasFee) && <dl className="personal-order-review-values pt-2 [font-variant-numeric:tabular-nums] [border-top:1px_solid_var(--ob-border)]">
        {estimatedQuantity && <div><dt>접수 예상 수량</dt><dd title={estimatedQuantity}>{formatTradeQuantity(estimatedQuantity, product.quantityStep)}{unit}</dd></div>}
        {notional && <div><dt>지정가 기준 금액</dt><dd title={notional.toFixed()}>{moneyLabel(notional.toFixed(), product.currency)}</dd></div>}
        {hasFee && <div>
          <dt>{notional ? '예상 수수료' : '수수료율'}</dt>
          <dd title={notional?.mul(feeRate).toFixed()}>{notional ? moneyLabel(notional.mul(feeRate).toFixed(), product.currency) : executionFeeLabel(product.feeRate)}</dd>
        </div>}
      </dl>}
      {(order.stopLoss || order.takeProfit) && <p className="personal-order-review-summary wrap-anywhere">
        {order.stopLoss && <>손절 <strong title={order.stopLoss}>{unitPriceLabel(order.stopLoss, product.currency, product.priceTick, personalAsset(product)?.id)}</strong> </>}
        {order.takeProfit && <>익절 <strong title={order.takeProfit}>{unitPriceLabel(order.takeProfit, product.currency, product.priceTick, personalAsset(product)?.id)}</strong></>}
        <span className="block">체결된 수량만큼 서버가 감시해요.</span>
      </p>}
      {order.amount !== undefined && <p className="personal-order-review-note">{hasFee ? '수수료 포함 한도이며, 수량은' : '수량은'} 주문 조건에 따라 확정돼요.</p>}
    </div>
    <footer className="personal-order-review-actions flex flex-wrap justify-end gap-2 p-[18px_24px_24px]">
      <button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={onClose}>취소하기</button>
      <button type="button" className="terminal-submit" data-side={order.side} disabled={busy} onClick={onSubmit}>
        {busy ? '주문 확인 중' : '주문'}
      </button>
    </footer>
  </FeatureDialog>
}

/** `side` starts the ticket on that direction, and a later change (a sheet reopened from the other button) switches to it. */
export function PersonalOrderTicket({ member, product, sellOnlyHolding = false, available, availableBuyAmountKrw, onChanged, side: requestedSide }: {
  member: string; product: Product | null; sellOnlyHolding?: boolean; available: string; availableBuyAmountKrw?: string | null; onChanged: () => void; side?: 'buy' | 'sell'
}) {
  const [selectedSide, setSide] = useState<'buy' | 'sell'>(requestedSide ?? 'buy')
  const [followedSide, setFollowedSide] = useState(requestedSide)
  if (requestedSide !== followedSide) {
    setFollowedSide(requestedSide)
    if (requestedSide) setSide(requestedSide)
  }
  const sellOnly = sellOnlyHolding || (product !== null && !isPersonalTradingProduct(product))
  const side = sellOnly ? 'sell' : selectedSide
  const { type, selectOrderType, price, setPrice } = useLimitPriceDraft(product)
  const [quantity, setQuantity] = useState('1')
  const [input, setInput] = useState<'quantity' | 'amount'>('quantity'), [amount, setAmount] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [exitOn, setExitOn] = useState(false), [stopLoss, setStopLoss] = useState(''), [takeProfit, setTakeProfit] = useState('')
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

  const changed = useRef(onChanged)
  useEffect(() => { changed.current = onChanged }, [onChanged])
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // The server pushes the committed order over the member channel; its key settles an unknown outcome.
  useEffect(() => subscribePersonalNotices((notice, data) => {
    const key = data && typeof data === 'object' ? (data as { clientKey?: unknown }).clientKey : undefined
    if ((notice !== 'order' && notice !== 'fill') || !key || key !== pendingRef.current?.clientKey) return
    try { clearPending(member) } catch { /* the record goes with the tab */ }
    pendingRef.current = null; setPendingState(null)
    showToast('주문이 접수됐어요.', 'info')
    changed.current()
  }), [member, showToast])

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
    && (type === 'market' || decimal(price))
  const withExit = side === 'buy' && exitOn
  const exitIssue = withExit ? exitPriceError(stopLoss, takeProfit) : null
  const estimate = valid && type === 'limit' ? (limitQuantity ?? new Money(quantity)).mul(price) : null
  useToastWhen(quantityIssue)
  useToastWhen(filtersError)
  useToastWhen(withExit && (stopLoss || takeProfit) && exitIssue)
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
    if (entryDisabled || !valid || !product || exitIssue) return
    setReview({
      product: { ...product }, notional: estimate, estimatedQuantity: limitQuantity?.toFixed(),
      order: { clientKey: crypto.randomUUID(), productId: product.id, side, type, timeInForce: type === 'market' ? 'IOC' : 'GTC', mode: 'simulation', ...(amountOrder ? { amount } : { quantity }), ...(type === 'limit' ? { limitPrice: price } : {}), ...(withExit ? exitPrices(stopLoss, takeProfit) : {}) },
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
      await sendUntilKnown(() => submitPersonal(order), resend, () => alive.current)
      drop(); setReview(null); onChanged()
    } catch (thrown) {
      setReview(null)
      // The member channel may already have settled it while the request was out.
      if (pendingRef.current?.clientKey !== order.clientKey) return
      const { error, outcome } = orderFailure(thrown, resend)
      if (outcome === 'accepted') { drop(); onChanged(); showToast('이미 접수된 주문이에요. 주문 내역을 새로 불러왔어요.', 'info'); return }
      if (outcome === 'rejected') { drop(); showToast(personalError(error)); return }
      showToast(`${personalError(error)} 주문 버튼을 다시 눌러 결과를 확인해 주세요.`)
    } finally { lock.current = false; if (alive.current) setBusy(false) }
  }
  return <>
    <form className="terminal-ticket min-w-0 self-stretch" aria-label="개인 모의매매 주문" onSubmit={preview}>
      <div className="personal-order-scroll">
        <div className="terminal-ticket-heading"><h2>주문</h2></div>
        <fieldset disabled={entryDisabled} className="m-0 min-w-0 border-0 p-0">
          <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(value => <button key={value} type="button" data-side={value} disabled={sellOnly && value === 'buy'} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'buy' ? '매수' : '매도'}</button>)}</div>
          <div className="terminal-order-method" role="group" aria-label="주문방법">{(['market', 'limit'] as const).map(value => <button key={value} type="button" aria-pressed={type === value} onClick={() => selectOrderType(value)}>{value === 'market' ? '시장가' : '지정가'}</button>)}</div>
          {type === 'limit' && <><label className="terminal-quantity-label block" htmlFor="personal-limit">주문가격 ({currencyLabel(product?.currency)})</label><div className="terminal-quantity"><input id="personal-limit" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></div></>}
          {side === 'buy' && <div className="terminal-order-sides terminal-input-mode [background:var(--ob-feature-well)]" role="group" aria-label="매수 입력 방식">{(['quantity', 'amount'] as const).map(value => <button key={value} type="button" aria-pressed={input === value} onClick={() => setInput(value)}>{value === 'quantity' ? '수량으로' : '금액으로'}</button>)}</div>}
          {amountOrder ? <>
            <label className="terminal-quantity-label block" htmlFor="personal-amount">매수 금액 ({hasFee && '수수료 포함 · '}{currency})</label>
            <div className="terminal-quantity"><input id="personal-amount" inputMode="decimal" aria-describedby={inputDescription ?? undefined} value={amount} onChange={e => setAmount(e.target.value)} /><span>{currency}</span></div>
          </> : <>
            <label className="terminal-quantity-label block" htmlFor="personal-quantity">수량</label>
            <div className="terminal-quantity"><input id="personal-quantity" inputMode="decimal" aria-describedby={inputDescription ?? undefined} value={quantity} onChange={e => setQuantity(e.target.value)} /><span>{unit}</span></div>
            {product && <OrderQuantityShortcuts product={product} type={type} quantity={quantity} setQuantity={setQuantity} available={side === 'sell' ? available : undefined} />}
          </>}
          {product && <p id="personal-input-hint" className="terminal-input-hint break-keep">
            <span className={amountOrder ? 'block' : 'block lg:flex lg:flex-wrap lg:gap-x-2'}>
              {!amountOrder && <span>
                {new Money(product.quantityStep).toFixed()}{unit} 단위로 입력 가능
              </span>}
              {side === 'buy' && <span className="block lg:ml-auto">총 보유 한도 1억 원</span>}
            </span>
            {side === 'sell' && <span className="mt-3 block">매도 가능 {formatTradeQuantity(available, product.quantityStep)}{unit}</span>}
            {side === 'buy' && availableBuyAmountKrw !== undefined && <span className="mt-3 block" title={availableBuyAmountKrw ?? undefined}>추가 매수 가능액 {availableBuyAmount}</span>}
          </p>}
          {side === 'buy' && <div className="personal-exit-option">
            <label className="terminal-quantity-label flex items-center gap-2"><input type="checkbox" checked={exitOn} onChange={e => setExitOn(e.target.checked)} />손절·익절 함께 설정</label>
            {exitOn && <>
              <label className="terminal-quantity-label block" htmlFor="personal-stop-loss">손절가 ({currency})</label>
              <div className="terminal-quantity"><input id="personal-stop-loss" inputMode="decimal" placeholder="비우면 손절 없음" value={stopLoss} onChange={e => setStopLoss(e.target.value)} /></div>
              <label className="terminal-quantity-label block" htmlFor="personal-take-profit">익절가 ({currency})</label>
              <div className="terminal-quantity"><input id="personal-take-profit" inputMode="decimal" placeholder="비우면 익절 없음" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} /></div>
            </>}
          </div>}
        </fieldset>
      </div>
      <dl className="terminal-estimate">
        {product && minimumNotional != null && <div id="personal-minimum-order"><dt>최소 주문금액</dt><dd title={minimumNotional}>{moneyLabel(minimumNotional, product.currency)}{hasFee && ' · 수수료 별도'}</dd></div>}
        {product && hasFee && <>
          <div><dt>수수료율</dt><dd>{executionFeeLabel(product?.feeRate)}</dd></div>
          <div><dt>예상 수수료</dt><dd title={estimate?.mul(feeRate).toFixed()}>{estimate ? moneyLabel(estimate.mul(feeRate).toFixed(), product.currency) : '체결 시 확정'}</dd></div>
        </>}
        {estimate && limitQuantity && <div><dt>예상 수량</dt><dd title={limitQuantity.toFixed()}>{formatTradeQuantity(limitQuantity.toFixed(), product?.quantityStep)}{unit}</dd></div>}
        <div><dt>주문금액</dt><dd title={estimate?.toFixed()}>{estimate && product ? moneyLabel(estimate.toFixed(), product.currency) : '체결 시 확정'}</dd></div>
      </dl>
      <button ref={orderButton} className="terminal-submit" data-side={pending?.side ?? side} disabled={broken ? false : pending ? busy : entryDisabled || !valid || !!exitIssue} type="submit">
        {broken ? '주문 내역 다시 확인' : pending ? busy ? '주문 확인 중' : `${pendingSide} 주문 다시 보내기` : `${side === 'buy' ? '매수' : '매도'} 주문`}
      </button>
    </form>
    {review && <PersonalOrderReview review={review} busy={busy}
      onClose={() => { if (!busy) setReview(null) }} onSubmit={() => { void send(pending ?? review.order) }} />}
  </>
}
