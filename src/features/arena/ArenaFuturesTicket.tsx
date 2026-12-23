import { personalAsset, tradingSymbol } from '../../lib/personal/api'
import { ArenaExitEstimate } from './ArenaExitEstimate'
import { useEntryExitSupport } from '../../lib/arena/attached-exit'
import { ArenaEntryConditions, emptyConditions } from './ArenaEntryConditions'
import { formatTradeQuantity } from '../../lib/trading-format'
import { currencyLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { limitPriceError, quantityError } from "../../lib/account/order-price-filters"
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { ArenaAutoFx } from './ArenaAutoFx'
import { expiredFxQuote } from '../../lib/arena/krw-buy-preview'
import { futuresFundingError, readFuturesFunding, type EntryCommand, type FuturesFundingReview } from '../../lib/arena/futures-funding'
import { authStore } from '../../lib/auth/session'
import { executionFeeLabel } from '../../lib/arena/api'
import { futuresEntrySourceIssue, futuresQuantityUnit, futuresSide, type FuturesProduct } from '../../lib/arena/futures'
import { arenaMetalContractSize } from '../../lib/arena/product-universe'
import { futuresRetryLabel, type FuturesCommands } from '../../lib/arena/use-futures-command'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToastWhen } from '../../shared/ui/Toast'
export function ArenaFuturesTicket({ member, id, product, enabled, buyingPowerLabel, commands }: { member: string; id: string; product: FuturesProduct | null; enabled: boolean; buyingPowerLabel: string; commands: FuturesCommands }) {
  const [side, setSide] = useState<'long' | 'short'>('long')
  const { type, selectOrderType, price, setPrice } = useLimitPriceDraft(product)
  const [quantity, setQuantity] = useState('1'), [leverage, setLeverage] = useState(1)
  const [draftReview, setReview] = useState<FuturesFundingReview | null>(null), [busy, setBusy] = useState(false)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const selected = useRef(product?.id)
  useLayoutEffect(() => { selected.current = product?.id }, [product?.id])
  const current = (rule: string) => alive.current && selected.current === rule && authStore.getSnapshot().user?.member.id === member
  const review = product && draftReview?.command.body.productRuleId === product.id ? draftReview : null
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!review?.estimate || commands.pending) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Date.parse(review.estimate.expiresAt) - Date.now() + 1))
    return () => clearTimeout(timer)
  }, [review, commands.pending])
  const expired = !!review?.estimate && expiredFxQuote(review.estimate.expiresAt, now)
  const lev = Math.min(leverage, product?.maxLeverage ?? 1)
  const contractSize = product && arenaMetalContractSize(product)
  const sourceIssue = product && futuresEntrySourceIssue(product)
  const allowed = !sourceIssue && enabled && product?.tradingEnabled && product.configurationComplete && !commands.pending && !commands.failed
  const positive = (v: string) => /^\d{1,30}(\.\d{1,18})?$/.test(v) && new Decimal(v).gt(0)
  // Market preview knows whether an opposite order only reduces the current position.
  const quantityIssue = product && positive(quantity) ? quantityError(product, quantity, type, type === 'market') : null
  const filtersError = product && type === 'limit' && positive(price) && positive(quantity) ? limitPriceError(product, price, quantity, false) : null
  const [conditionDraft, setConditionDraft] = useState({ key: '', value: emptyConditions })
  const conditionKey = JSON.stringify([product?.id, side])
  const conditions = conditionDraft.key === conditionKey ? conditionDraft.value : emptyConditions
  const attachedExit = product && (conditions.stop || conditions.take) ? {
    mode: conditions.mode, ...(conditions.stop && { stopLoss: conditions.stop }), ...(conditions.take && { takeProfit: conditions.take }),
  } : undefined
  const supportsExit = useEntryExitSupport(!!attachedExit)
  const awaitingAttachmentApi = !!attachedExit && !supportsExit
  const valid = !awaitingAttachmentApi && !quantityIssue && !filtersError && !!product && allowed && positive(quantity) && new Decimal(quantity).mod(product.quantityStep).isZero() && new Decimal(quantity).lte(product.maxQuantity) && (type === 'market' || positive(price))
  useToastWhen(quantityIssue)
  useToastWhen(filtersError)
  useToastWhen(!allowed && !commands.pending && !commands.failed && (sourceIssue ?? '현재 신규 선물 주문을 할 수 없어요.'), 'info')
  async function quote(command: EntryCommand) {
    if (lock.current || commands.busy || commands.pending || !product || !allowed) return
    lock.current = true
    setBusy(true)
    try {
      const next = await readFuturesFunding(id, command, product.currency)
      if (current(command.body.productRuleId)) {
        setNow(Date.now())
        setReview(next)
      }
    } catch (e) {
      const issue = futuresFundingError(e)
      if (current(command.body.productRuleId)) {
        if (review) setReview({ command, issue })
        else commands.notify(issue)
      }
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  function prepare(e: FormEvent) {
    e.preventDefault()
    if (commands.failed) { commands.recheck(); return }
    if (commands.pending) { void commands.send(commands.pending); return }
    if (!valid || !product) return
    const body = { ...(attachedExit && { attachedExit }), clientKey: crypto.randomUUID(), productRuleId: product.id, quantity, leverage: lev, side, mode: 'simulation' as const }
    const label = personalAsset(product)?.name.ko ?? tradingSymbol(product) ?? product.code
    void quote(type === 'limit'
      ? { kind: 'limit', label, body: { ...body, timeInForce: 'GTC', limitPrice: price, reduceOnly: false } }
      : { kind: 'market', label, body })
  }
  async function confirm() {
    if (!review || busy || commands.busy || !current(review.command.body.productRuleId)) return
    if (!commands.pending && (!allowed || review.issue || (review.estimate && expiredFxQuote(review.estimate.expiresAt)))) {
      setNow(Date.now())
      return
    }
    let kept = false
    const ok = await commands.send(review.command, issue => {
      if (!current(review.command.body.productRuleId)) return
      // Keep the review open: the FX issue is shown inside it and the order can go out without auto FX.
      kept = true
      const command = structuredClone(review.command)
      command.body.clientKey = crypto.randomUUID()
      delete command.body.autoFx
      setReview({ command, issue })
    })
    if ((ok || !kept) && alive.current) setReview(null)
  }
  return <><form className="terminal-ticket futures-ticket min-w-0 self-stretch" aria-label="대회 선물 주문" onSubmit={prepare}>
    <div className="futures-ticket-fields">
      <div className="terminal-ticket-heading"><h2>주문</h2>
        <div className="futures-ticket-leverage"><label htmlFor="futures-leverage">레버리지</label>
          <select id="futures-leverage" value={lev} disabled={!allowed || busy || commands.busy} onChange={e => setLeverage(Number(e.target.value))}>
            {Array.from({ length: product?.maxLeverage ?? 1 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}배</option>)}
          </select>
        </div>
      </div>
      <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!allowed || busy || commands.busy}>
        <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="선물 주문 방향">{(['long', 'short'] as const).map(s => <button type="button" key={s} aria-pressed={side === s} data-side={s === 'long' ? 'buy' : 'sell'} onClick={() => setSide(s)}>{futuresSide(s)}</button>)}</div>
        <div className="terminal-order-method" role="group" aria-label="주문방법">{(['market', 'limit'] as const).map(t => <button type="button" key={t} aria-pressed={type === t} onClick={() => selectOrderType(t)}>{t === 'market' ? '시장가' : '지정가'}</button>)}</div>
        {type === 'limit' && <div className="futures-ticket-field"><label htmlFor="futures-price" className="terminal-quantity-label block">주문가격</label><div className="terminal-quantity"><input id="futures-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /><span>{currencyLabel(product?.currency)}</span></div></div>}
        <div className="futures-ticket-field"><label htmlFor="futures-quantity" className="terminal-quantity-label block">수량</label>
          <div className="terminal-quantity"><input id="futures-quantity" inputMode="decimal" value={quantity} onChange={e => setQuantity(e.target.value)} /><span>{futuresQuantityUnit(product?.unit)}</span></div>
        </div>
        {product && <OrderQuantityShortcuts product={product} type={type} quantity={quantity} setQuantity={setQuantity} />}
        <dl className="arena-ticket-facts">
          {product && <div><dt>수량 단위</dt><dd>{new Decimal(product.quantityStep).toFixed()}{futuresQuantityUnit(product.unit)}</dd></div>}
          {contractSize && <div><dt>1계약</dt><dd>{contractSize}</dd></div>}
          <div><dt>주문 가능 금액</dt><dd>{buyingPowerLabel}</dd></div>
        </dl>
      </fieldset>
    </div>
    {product && <ArenaEntryConditions currency={product.currency} priceTick={product.priceTick} instrumentId={product.instrumentId} key={conditionKey} value={conditions} short={side === 'short'} onChange={value => setConditionDraft({ key: conditionKey, value })} />}
    <dl className="terminal-estimate">
      {type === 'limit' && product?.minNotional != null && <div><dt>최소 주문금액</dt><dd title={product.minNotional}>{moneyLabel(product.minNotional, product.currency)}</dd></div>}
      {product && new Decimal(product.executionFeeRate).gt(0) && <div><dt>체결 수수료</dt><dd>{executionFeeLabel(product.executionFeeRate)}</dd></div>}
      <div><dt>증거금 방식</dt><dd>격리</dd></div>
    </dl>
    <button type="submit" className="terminal-submit" data-side={side === 'long' ? 'buy' : 'sell'} disabled={!commands.failed && (busy || commands.busy || (!commands.pending && !valid))}>{commands.failed ? '주문 내역 다시 확인' : busy || commands.busy ? '확인 중' : commands.pending ? futuresRetryLabel(commands.pending) : `${futuresSide(side)} 주문`}</button>
  </form>
  {review && <FeatureDialog className="arena-futures-confirm" variant="confirmation" title={`${review.command.label} ${futuresSide(review.command.body.side)} ${formatTradeQuantity(review.command.body.quantity, product?.quantityStep)}계약 주문`} dismissible={!busy && !commands.busy} onClose={() => setReview(null)}><div className="feature-dialog-content"><dl className="arena-review-facts">
      <div><dt>레버리지</dt><dd>{review.command.body.leverage}배</dd></div>
      <div><dt>주문 방식</dt><dd title={review.command.kind === 'limit' ? review.command.body.limitPrice : undefined}>{review.command.kind === 'market' ? '시장가 (잔량 취소)' : `지정가 ${unitPriceLabel(review.command.body.limitPrice, product?.currency ?? '', product?.priceTick, product?.instrumentId)}`}</dd></div>
      <div><dt>주문 수량</dt><dd title={review.command.body.quantity}>{formatTradeQuantity(review.command.body.quantity, product?.quantityStep)}계약</dd></div>
      {review.preview && <>
        {review.preview.closedQuantity != null && new Decimal(review.preview.closedQuantity).gt(0) && <div><dt>기존 포지션 종료 수량</dt><dd title={review.preview.closedQuantity}>{formatTradeQuantity(review.preview.closedQuantity, product?.quantityStep)}계약</dd></div>}
        {review.preview.unfilledQuantity != null && new Decimal(review.preview.unfilledQuantity).gt(0) && <div><dt>미체결 예상</dt><dd title={review.preview.unfilledQuantity}>{formatTradeQuantity(review.preview.unfilledQuantity, product?.quantityStep)}계약</dd></div>}
      </>}
      {review.limitPreview && <div><dt>예상 예약금</dt><dd title={review.limitPreview.requiredAmount}>{moneyLabel(review.limitPreview.requiredAmount, review.limitPreview.currency)}</dd></div>}
    </dl>
    <ArenaExitEstimate estimate={review.preview?.attachedExit ?? review.limitPreview?.attachedExit} currency={product?.currency} priceTick={product?.priceTick} instrumentId={product?.instrumentId} />
    {(review.estimate || review.issue) && <ArenaAutoFx estimate={review.estimate} issue={review.issue} expired={expired} disabled={busy || commands.busy || !!commands.pending} onRefresh={() => void quote(review.command)} />}
    {review.command.kind === 'limit' && <p>반대 포지션을 먼저 줄이고 남은 수량으로 진입합니다.</p>}
    <div className="account-dialog-actions"><button type="button" className="feature-button whitespace-nowrap" disabled={busy || commands.busy} onClick={() => setReview(null)}>취소</button><button className="feature-button primary whitespace-nowrap" disabled={busy || commands.busy || (!commands.pending && (!allowed || !!review.issue || expired))} onClick={() => void confirm()}>{commands.busy ? '처리 중' : '동의하고 선물 주문'}</button></div>
  </div></FeatureDialog>}</>
}
