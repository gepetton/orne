import { useState, type FormEvent } from 'react'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToast, useToastWhen } from '../../shared/ui/Toast'
import { currencyLabel } from '../../lib/currency'
import { amendExit, attachExit, cancelExit, exitStatus, personalAsset, personalError, personalQuantityUnit, type ExitOrder, type Product } from '../../lib/personal/api'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { exitPriceError, exitPrices, exitProduct, type useActiveExits } from '../../lib/personal/exits'

/** Sets (for a BUY order) or changes (for an armed condition) the two prices. */
export function PersonalExitEditor({ product, orderId, exit, onClose, onDone }: {
  product: Product | undefined; orderId?: string; exit?: ExitOrder; onClose: () => void; onDone: () => void
}) {
  const [stopLoss, setStopLoss] = useState(exit?.stopLoss ?? '')
  const [takeProfit, setTakeProfit] = useState(exit?.takeProfit ?? '')
  const [clientKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [showToast] = useToast()
  const issue = exitPriceError(stopLoss, takeProfit)
  const currency = currencyLabel(product?.currency ?? exit?.currency)
  const name = product ? personalAsset(product)?.name.ko ?? product.code : '보유 종목'
  useToastWhen((stopLoss || takeProfit) && issue)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || issue) return
    setBusy(true)
    try {
      const prices = exitPrices(stopLoss, takeProfit)
      // Setting carries a client key and changing sets the same prices again, so a resend is safe.
      if (exit) await sendUntilKnown(() => amendExit(exit.id, prices), false)
      else if (orderId) await sendUntilKnown(() => attachExit(orderId, prices, clientKey), false)
      onDone()
    } catch (thrown) {
      const { error, outcome } = orderFailure(thrown, false)
      if (outcome === 'accepted') { onDone(); showToast('이미 설정된 손절·익절이에요. 목록을 새로 불러왔어요.', 'info'); return }
      showToast(outcome === 'unknown' ? `${personalError(error)} 저장을 다시 눌러 주세요.` : personalError(error))
    } finally { setBusy(false) }
  }
  return <FeatureDialog title={<>{name} 손절·익절 {exit ? '수정' : '설정'}</>} variant="confirmation" className="personal-order-review" dismissible={!busy} onClose={onClose}>
    <form className="personal-order-review-body" onSubmit={submit}>
      <label className="terminal-quantity-label block" htmlFor="personal-exit-stop">손절가 ({currency})</label>
      <div className="terminal-quantity"><input id="personal-exit-stop" inputMode="decimal" placeholder="비우면 손절 없음" value={stopLoss} onChange={e => setStopLoss(e.target.value)} /></div>
      <label className="terminal-quantity-label block" htmlFor="personal-exit-take">익절가 ({currency})</label>
      <div className="terminal-quantity"><input id="personal-exit-take" inputMode="decimal" placeholder="비우면 익절 없음" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} /></div>
      <p className="personal-order-review-note break-keep">매도 호가가 손절가 이하나 익절가 이상이 되면 서버가 이 매수의 체결 수량을 시장가로 매도해요. 다 팔리지 않으면 남은 수량을 다시 매도하고, 브라우저를 닫아도 동작해요.</p>
      <footer className="personal-order-review-actions flex flex-wrap justify-end gap-2 pt-4">
        <button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={onClose}>닫기</button>
        <button type="submit" className="terminal-submit" data-side="sell" disabled={busy || !!issue}>{busy ? '저장 중' : '저장'}</button>
      </footer>
    </form>
  </FeatureDialog>
}

const attemptTime = (value: string) => new Date(value).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour12: false })

/** Active conditions on the holdings tab: what is watched, at which prices, with change and release. */
export function PersonalExitList({ exits, products, onChanged }: {
  exits: ReturnType<typeof useActiveExits>; products: Product[]; onChanged: () => void
}) {
  const [editing, setEditing] = useState<ExitOrder | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [showToast] = useToast()
  useToastWhen(exits.error)
  if (!exits.items.length && !exits.error) return null
  async function release(exit: ExitOrder) {
    if (busy) return
    setBusy(exit.id)
    try { await sendUntilKnown(() => cancelExit(exit.id), false); onChanged() }
    catch (thrown) {
      const { error, outcome } = orderFailure(thrown, false)
      // A condition that already ended cannot be released again: reread the list.
      if (outcome === 'rejected') onChanged()
      showToast(outcome === 'unknown' ? `${personalError(error)} 해제를 다시 눌러 주세요.` : personalError(error))
    } finally { setBusy(null) }
  }
  return <section className="activity-exits" aria-label="손절·익절">
    <h3 className="activity-exits-title">손절·익절 {exits.items.length > 0 && <small>{exits.items.length}건</small>}</h3>
    {exits.error && <button className="activity-action" type="button" onClick={exits.reload}>다시 확인</button>}
    <ul className="activity-records">{exits.items.map(exit => {
      const product = exitProduct(exit, products)
      const name = product ? personalAsset(product)?.name.ko ?? product.code : exit.marketId
      const unit = product ? personalQuantityUnit(product) : ''
      // A latched condition shows what is still to sell, not what was covered.
      const shown = exit.status === 'triggered' && exit.pendingQuantity != null ? exit.pendingQuantity : exit.coveredQuantity
      return <li key={exit.id}>
        <div className="activity-asset"><span><strong>{name}</strong><small>{exitStatus(exit)} · <CompactAmount value={shown} unit={unit} quantityStep={product?.quantityStep ?? null} />
          {exit.status === 'triggered' && exit.lastAttemptAt && <> · 마지막 시도 <time dateTime={exit.lastAttemptAt}>{attemptTime(exit.lastAttemptAt)}</time></>}</small></span></div>
        <div className="activity-record-value text-right wrap-anywhere">
          <div>
            {exit.stopLoss && <><span className="activity-order-price-label">손절 </span><CompactAmount value={exit.stopLoss} unit={exit.currency} priceTick={product?.priceTick ?? null} />{' '}</>}
            {exit.takeProfit && <><span className="activity-order-price-label">익절 </span><CompactAmount value={exit.takeProfit} unit={exit.currency} priceTick={product?.priceTick ?? null} /></>}
          </div>
          {(exit.status === 'armed' || exit.status === 'triggered') && <small>
            {exit.status === 'armed' && <><button className="activity-action" type="button" disabled={busy !== null} onClick={() => setEditing(exit)}>수정</button>{' '}</>}
            <button className="activity-action" type="button" disabled={busy !== null} onClick={() => { void release(exit) }}>{busy === exit.id ? '해제 중' : '해제'}</button>
          </small>}
        </div>
      </li>
    })}</ul>
    {editing && <PersonalExitEditor product={exitProduct(editing, products)} exit={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); onChanged() }} />}
  </section>
}
