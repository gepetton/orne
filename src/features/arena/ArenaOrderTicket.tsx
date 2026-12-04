import { ArenaExitEstimate } from './ArenaExitEstimate'
import { useEntryExitSupport, type ExitEstimate } from '../../lib/arena/attached-exit'
import { ArenaEntryConditions, emptyConditions } from './ArenaEntryConditions'
import { personalQuantityUnit } from '../../lib/personal/api'
import { isArenaSellOnlyProduct } from '../../lib/arena/product-universe'
import { formatTradeQuantity } from '../../lib/trading-format'
import { currencyLabel, executionFeeLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { limitPriceError, quantityError } from "../../lib/account/order-price-filters"
import { expiredFxQuote, readKrwBuyPreview } from '../../lib/arena/krw-buy-preview'
import { ArenaAutoFx } from './ArenaAutoFx'
import type { AutoFxEstimate } from '../../lib/arena/fx'
import { fxError } from '../../lib/arena/fx'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { memberApi } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { arenaDate, type Product } from '../../lib/arena/api'
import { clearPending, loadPending, savePending, submitOrder, terminalFailure, tradingError, tradingPath, type PendingOrder, type SellPreview } from '../../lib/arena/trading'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

type Review = { exitEstimate?: ExitEstimate | null; pending: PendingOrder; code: string; currency: string; unit: string; total?: string; filled?: string; unfilled?: string; asOf?: string; fx?: AutoFxEstimate | null; fxIssue?: string }
export function ArenaOrderTicket({ member, competitionId, product, heldOnly, available, buyingPowerLabel, enabled, onChanged }: { member: string; competitionId: string; product: Product | null; heldOnly: boolean; available: string | null; buyingPowerLabel: string; enabled: boolean; onChanged: () => void }) {
  const [selectedSide, setSide] = useState<'buy' | 'sell'>('buy')
  const { type, selectOrderType, price, setPrice } = useLimitPriceDraft(product)
  const sellOnly = heldOnly || (product !== null && isArenaSellOnlyProduct(product))
  const side = sellOnly ? 'sell' : selectedSide
  const [quantity, setQuantity] = useState('1')
  const [restored] = useState(() => { try { return { pending: loadPending(member, competitionId), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPending] = useState<PendingOrder | null>(restored.pending), [draftReview, setReview] = useState<Review | null>(null)
  const review = draftReview?.pending.body.productRuleId === product?.id ? draftReview : null
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [now, setNow] = useState(Date.now)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (!review) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [review])
  const activeProduct = useRef(product?.id)
  useLayoutEffect(() => {
    activeProduct.current = product?.id
  }, [product?.id])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  const decimal = (v: string) => /^\d{1,30}(\.\d{1,18})?$/.test(v) && new Decimal(v).gt(0)
  const unit = product ? personalQuantityUnit(product) : ''
  const hasFee = !!product && new Decimal(product.executionFeeRate).gt(0)
  const notional = type === 'limit' && decimal(price) && decimal(quantity) ? new Decimal(price).mul(quantity).toFixed() : null
  const quantityIssue = product && decimal(quantity) ? quantityError(product, quantity, type, side === 'sell') : null
  const filtersError = product && type === 'limit' && decimal(price) && decimal(quantity) ? limitPriceError(product, price, quantity, side === 'sell', hasFee) : null
  const [conditionDraft, setConditionDraft] = useState({ key: '', value: emptyConditions })
  const conditionKey = JSON.stringify([product?.id, side])
  const conditions = conditionDraft.key === conditionKey ? conditionDraft.value : emptyConditions
  const canAttach = !!product && side === 'buy'
  const attachedExit = canAttach && (conditions.stop || conditions.take) ? {
    mode: conditions.mode, ...(conditions.stop && { stopLoss: conditions.stop }), ...(conditions.take && { takeProfit: conditions.take }),
  } : undefined
  const supportsExit = useEntryExitSupport(!!attachedExit)
  const awaitingAttachmentApi = !!attachedExit && !supportsExit
  const valid = !awaitingAttachmentApi && !quantityIssue && !filtersError && product && enabled && decimal(quantity) && new Decimal(quantity).mod(product.quantityStep).isZero() && new Decimal(quantity).lte(product.maxQuantity)
    && (side === 'buy' || available != null && new Decimal(quantity).lte(available)) && (type === 'market' || decimal(price))
  async function buyReview(order: PendingOrder, item: Product, unit: string): Promise<Review> {
    const { pending, preview, issue } = await readKrwBuyPreview(competitionId, order, item.currency)
    return {
      pending, exitEstimate: preview?.attachedExit, code: item.code, currency: item.currency, unit, total: preview?.cashAmount,
      filled: preview?.estimatedFilledQuantity, unfilled: preview?.unfilledQuantity, asOf: preview?.sourceAt,
      fx: pending.body.autoFx ? preview?.fx : null, fxIssue: issue,
    }
  }
  async function preview(event: FormEvent) {
    event.preventDefault()
    if (!valid || !product || lock.current || pending || restored.failed) return
    lock.current = true; setBusy(true); setError('')
    const base = { ...(attachedExit && { attachedExit }), clientKey: crypto.randomUUID(), productRuleId: product.id, side, quantity, mode: 'simulation' as const }
    try {
      let next: Review
      if (type === 'limit') {
        const order: PendingOrder = { kind: 'limit', body: { ...base, timeInForce: 'GTC', limitPrice: price } }
        if (side === 'buy') {
          next = await buyReview(order, product, unit)
        } else {
          const total = new Decimal(quantity).mul(price).mul(new Decimal(1).minus(product.executionFeeRate)).toFixed()
          next = { pending: order, code: product.code, currency: product.currency, unit: unit, total }
        }
      } else {
        const body = { ...base, type: 'market' as const, timeInForce: 'IOC' as const }
        if (side === 'buy') {
          next = await buyReview({ kind: 'market', body }, product, unit)
        } else {
          const q = new URLSearchParams({ productRuleId: product.id, side, quantity })
          const p = await memberApi<SellPreview>(`${tradingPath(competitionId)}/spot-preview?${q}`)
          next = { pending: { kind: 'market', body }, code: product.code, currency: p.currency, unit, total: p.cashAmount, filled: p.estimatedFilledQuantity, unfilled: p.unfilledQuantity, asOf: p.sourceAt }
        }
      }
      if (current() && activeProduct.current === product.id) { setNow(Date.now()); setReview(next) }
    } catch (e) { if (current() && activeProduct.current === product.id) setError(fxError(e) ?? tradingError(e)) }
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
    if (!pending && !enabled) { setError('계좌 상태를 확인한 후 주문해 주세요.'); return }
    lock.current = true; setBusy(true); setError('')
    try { savePending(member, competitionId, order); setPending(order) }
    catch { setError('주문 복구 정보를 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); lock.current = false; setBusy(false); return }
    try {
      await submitOrder(competitionId, order)
      clearPending(member, competitionId)
      if (current()) { setPending(null); setReview(null); onChanged() }
    } catch (e) {
      const fxIssue = fxError(e)
      if (terminalFailure(e)) {
        clearPending(member, competitionId)
        if (current()) {
          setPending(null)
          if (fxIssue && review && activeProduct.current === order.body.productRuleId && order.body.autoFx) {
            const next = structuredClone(order)
            next.body.clientKey = crypto.randomUUID()
            delete next.body.autoFx
            setReview({ ...review, pending: next, fx: null, fxIssue })
            return
          }
          setReview(null)
        }
      }
      if (current()) setError(fxIssue ?? tradingError(e))
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  const reviewBlocked = !!review?.fxIssue || (sellOnly && review?.pending.body.side === 'buy')
  const fxExpired = !!review?.fx && expiredFxQuote(review.fx.expiresAt, now)
  return <>
    <form className="terminal-ticket min-w-0 self-stretch" aria-label="대회 일반매매 주문" onSubmit={preview}>
      <div className="personal-order-scroll">
        <div className="terminal-ticket-heading"><h2>주문</h2></div>
        <fieldset disabled={busy || !!pending || !product || !enabled || restored.failed} className="m-0 min-w-0 border-0 p-0">
          <div className="terminal-order-sides [background:var(--orne-surface-04)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(s => <button key={s} type="button" data-side={s} disabled={sellOnly && s === 'buy'} aria-pressed={side === s} onClick={() => setSide(s)}>{s === 'buy' ? '매수' : '매도'}</button>)}</div>
          <div className="terminal-order-method" role="group" aria-label="주문방법">{(['market', 'limit'] as const).map(t => <button key={t} type="button" aria-pressed={type === t} onClick={() => selectOrderType(t)}>{t === 'market' ? '시장가' : '지정가'}</button>)}</div>
          {type === 'limit' && <><label htmlFor="arena-price" className="terminal-quantity-label block">주문가격 ({currencyLabel(product?.currency)})</label><div className="terminal-quantity"><input id="arena-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></div></>}
          <label htmlFor="arena-quantity" className="terminal-quantity-label block">수량</label>
          <div className="terminal-quantity"><input id="arena-quantity" inputMode="decimal" value={quantity} onChange={e => setQuantity(e.target.value)} /><span>{unit}</span></div>
          {product && <OrderQuantityShortcuts product={product} type={type} quantity={quantity} setQuantity={setQuantity} available={side === 'sell' ? available ?? '0' : undefined} />}
          <dl className="arena-ticket-facts">
            {product && <div><dt>수량 단위</dt><dd>{new Decimal(product.quantityStep).toFixed()}{unit}</dd></div>}
            <div><dt>{side === 'sell' ? '매도 가능' : '주문 가능 금액'}</dt>
              <dd>{side === 'sell' ? (available != null ? formatTradeQuantity(available, product?.quantityStep) + unit : '확인 중') : buyingPowerLabel}</dd></div>
          </dl>
          {quantityIssue && <p role="alert">{quantityIssue}</p>}{filtersError && <p role="alert">{filtersError}</p>}
        </fieldset>
        {!enabled && <p role="status">현재 신규 주문이 중단됐어요.</p>}
        {restored.failed && <p role="alert">저장된 주문을 복원하지 못했습니다. 주문 내역 확인 전에는 새 주문을 보낼 수 없습니다.</p>}
        {error && <p role="alert">{error}</p>}
        {pending && !review && <div><p className="terminal-ticket-note">확인 대기: {pending.body.side === 'buy' ? '매수' : '매도'} {formatTradeQuantity(pending.body.quantity)}</p><button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={() => void send(pending)}>{busy ? '확인 중' : '같은 주문 확인·재시도'}</button></div>}
      </div>
      {canAttach && <ArenaEntryConditions currency={product.currency} priceTick={product.priceTick} instrumentId={product.instrumentId} key={conditionKey} value={conditions} short={false} onChange={value => setConditionDraft({ key: conditionKey, value })} />}
      <dl className="terminal-estimate">
        {side === 'buy' && product?.minNotional != null && <div><dt>최소 주문금액</dt><dd title={product.minNotional}>{moneyLabel(product.minNotional, product.currency)}</dd></div>}
        {product && hasFee && <div><dt>수수료율</dt><dd>{executionFeeLabel(product.executionFeeRate)}</dd></div>}
        <div><dt>주문금액</dt><dd title={notional ?? undefined}>{notional && product ? moneyLabel(notional, product.currency) : '체결 시 확정'}</dd></div>
      </dl>
      <button type="submit" className="terminal-submit" data-side={side} disabled={!valid || busy || !!pending || restored.failed}>{busy ? '주문 확인 중' : `${side === 'buy' ? '매수' : '매도'} 주문`}</button>
    </form>
    {review && <FeatureDialog variant="confirmation" title="대회 모의주문 확인" dismissible={!busy} onClose={() => setReview(null)}><div className="feature-dialog-content"><h3>{review.code} {review.pending.body.side === 'buy' ? '매수' : '매도'}</h3>
      <dl className="arena-review-facts">
        <div><dt>주문 방식</dt><dd>{review.pending.kind === 'market' ? '시장가 (잔량 취소)' : '지정가 (취소 전까지)'}</dd></div>
        {review.pending.kind === 'limit' && <div><dt>주문가격</dt><dd title={review.pending.body.limitPrice}>{unitPriceLabel(review.pending.body.limitPrice, review.currency, product?.priceTick, product?.instrumentId)}</dd></div>}
        <div><dt>주문 수량</dt><dd title={review.pending.body.quantity}>{formatTradeQuantity(review.pending.body.quantity, product?.quantityStep)}{review.unit}</dd></div>
        {review.filled != null && <div><dt>예상 체결</dt><dd title={review.filled}>{formatTradeQuantity(review.filled, product?.quantityStep)}{review.unit}</dd></div>}
        {review.unfilled != null && new Decimal(review.unfilled).gt(0) && <div><dt>미체결 예상</dt><dd title={review.unfilled}>{formatTradeQuantity(review.unfilled, product?.quantityStep)}{review.unit}</dd></div>}
        {review.total != null && <div><dt>예상 {review.pending.body.side === 'buy' ? '필요 금액' : '수령액'} (수수료 반영)</dt><dd title={review.total}>{moneyLabel(review.total, review.currency)}</dd></div>}
      </dl>
      {review.asOf && <small>호가 기준 {arenaDate(review.asOf)}</small>}
      <ArenaExitEstimate estimate={review.exitEstimate} currency={review.currency} priceTick={product?.priceTick} instrumentId={product?.instrumentId} />{(review.fx || review.fxIssue) && <ArenaAutoFx estimate={review.fx} issue={review.fxIssue} expired={fxExpired} disabled={busy || !!pending || !enabled} onRefresh={refreshFunding} />}{error && <p role="alert">{error}</p>}<div className="account-dialog-actions"><button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={() => setReview(null)}>취소</button><button className="feature-button primary whitespace-nowrap" disabled={busy || (!pending && (reviewBlocked || fxExpired || !enabled))} onClick={() => void send(pending ?? review.pending)}>{busy ? '주문 확인 중' : pending ? '같은 주문 확인·재시도' : '주문'}</button></div></div></FeatureDialog>}
  </>
}
