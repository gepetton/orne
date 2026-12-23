import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { authStore } from '../../lib/auth/session'
import { arenaDate } from '../../lib/arena/api'
import { conditionKey, conditionalStatus, restoreCondition, type ConditionalOrder, type ExitKind, type AttachedExitHistory } from '../../lib/arena/exit-orders'
import { useArenaRead } from '../../lib/arena/use-arena'
import { cancelArenaOrder, placeArenaOrder, useArenaCommandConfirmed, useArenaListPoll } from '../../lib/arena/arena-notices'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { statusLabel, tradingError, tradingPath } from '../../lib/arena/trading'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import type { Product } from '../../lib/arena/api'
import { formatTradeQuantity, formatTradeRate } from '../../lib/trading-format'
import { useToast, useToastWhen } from '../../shared/ui/Toast'
import './arena-exit-orders.css'

const AttachmentContext = createContext<(key: string, value?: AttachedExitHistory) => void>(() => {})

type ExitOrderProps = {
  products: Product[]
  member: string
  id: string
  kind: ExitKind
  name: (rule: string) => string
  showStandalone?: boolean
  parents: { attachedExit?: AttachedExitHistory | null }[]
  marketIds: string[]
  children: (attached: (a?: AttachedExitHistory | null) => ReactNode, triggered: (id: string) => ReactNode, empty: boolean, cancelCondition: (id: string) => ReactNode) => ReactNode
  revision: number
  refresh: () => void
}

export function ArenaExitOrders({ products, member, id, kind, name, parents, marketIds, revision, refresh, children, showStandalone = true }: ExitOrderProps) {
  const key = conditionKey(member, id, kind), suffix = `${kind}-exit-orders`
  const orders = useTradingPage<ConditionalOrder>(id, suffix, revision, true, useArenaListPoll())
  const [restored] = useState(() => { try { return { pending: restoreCondition(key, kind), invalid: false } } catch { return { pending: null, invalid: true } } })
  const [pending, setPending] = useState(restored.pending)
  const [busy, setBusy] = useState<string | null>(null)
  const [showToast] = useToast()
  const lock = useRef(false), alive = useRef(true), dropped = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    // A broken record cannot be resent: drop it and reread, so the history shows what the server holds.
    if (!restored.invalid || dropped.current) return
    dropped.current = true
    try { sessionStorage.removeItem(key) } catch { /* nothing stored */ }
    refresh()
    showToast('이전 조건 주문 정보를 읽지 못해 내역을 새로 불러왔어요.', 'info')
  }, [restored.invalid, key, refresh, showToast])
  useEffect(() => {
    const p = restored.pending
    if (p) showToast(`이전 ${p.target.label} 조건 주문(수량 ${formatTradeQuantity(p.body.quantity)})의 결과를 아직 확인하지 못했어요. 조건 주문 다시 보내기를 눌러 주세요.`, 'info', 6000)
  }, [restored.pending, showToast])
  const current = () => alive.current && authStore.getSnapshot().user?.member.id === member
  useArenaCommandConfirmed(id, pending?.body.clientKey, () => {
    if (lock.current || !current()) return
    try { sessionStorage.removeItem(key) } catch { /* nothing stored */ }
    setPending(null); refresh()
    showToast('조건 주문이 등록됐어요.', 'info')
  })
  async function submit() {
    const p = pending
    if (!p || lock.current || !current()) return
    lock.current = true; setBusy('submit')
    const drop = () => { try { sessionStorage.removeItem(key) } catch { /* nothing stored */ } }
    try {
      try { sessionStorage.setItem(key, JSON.stringify(p)) } catch { /* kept in memory */ }
      const result = await sendUntilKnown(() => placeArenaOrder<ConditionalOrder>(id, `${kind}-exit`, `${tradingPath(id)}/${suffix}`, p.body), true, current)
      drop()
      if (current()) { setPending(null); showToast(`조건 주문을 등록했어요. 주문 수량 ${formatTradeQuantity(result.monitoredQuantity)}`, 'info'); refresh() }
    } catch (thrown) {
      const { error: e, outcome } = orderFailure(thrown, true)
      if (outcome !== 'unknown') { drop(); if (current()) { setPending(null); refresh() } }
      if (current()) showToast(outcome === 'accepted' ? '이미 등록된 조건 주문이에요. 내역을 새로 불러왔어요.'
        : outcome === 'rejected' ? tradingError(e) : `${tradingError(e)} 조건 주문 다시 보내기를 눌러 결과를 확인해 주세요.`)
    } finally { lock.current = false; if (current()) setBusy(null) }
  }
  async function cancel(order: string) {
    if (lock.current || !current()) return
    lock.current = true; setBusy(order)
    try { await cancelArenaOrder(id, `${kind}-exit`, `${tradingPath(id)}/${suffix}/${encodeURIComponent(order)}/cancel`, order); if (current()) refresh() }
    catch (e) { if (current()) { showToast(tradingError(e)); orders.reload() } }
    finally { lock.current = false; if (current()) setBusy(null) }
  }
  const [pageAttachments, setPageAttachments] = useState<Record<string, AttachedExitHistory>>({})
  const register = useCallback((key: string, value?: AttachedExitHistory) => {
    setPageAttachments(previous => {
      if (previous[key] === value) return previous
      const next = { ...previous }
      if (value) next[key] = value
      else delete next[key]
      return next
    })
  }, [])
  const shown = pending
  const waitingError = orders.items.find(o => o.lastError)?.lastError
  useToastWhen(waitingError && `조건 주문 처리 대기: ${waitingError}`, 'info')
  const linked = new Set<string>()
  const triggers = new Map<string, string>()
  for (const attachment of [...parents.map(p => p.attachedExit), ...Object.values(pageAttachments)]) {
    for (const leg of attachment?.legs ?? []) {
      linked.add(leg.conditionId)
      if (leg.iocOrderId && leg.triggerKind) triggers.set(leg.iocOrderId, leg.triggerKind)
    }
  }
  for (const order of orders.items) {
    if (order.iocOrderId && order.triggerKind) triggers.set(order.iocOrderId, order.triggerKind)
  }
  const standalone = orders.items.filter(o => !linked.has(o.id) && !(o.iocOrderId && marketIds.includes(o.iocOrderId)))
  function renderAttached(a?: AttachedExitHistory | null) {
    if (!a) return null
    const level = (value: string) => a.mode === 'percent'
      ? <span title={value}>{formatTradeRate(value, 4).replace(/\.?0+$/, '')}%</span>
      : <CompactAmount value={value} unit={a.currency} priceTick={a.priceTick ?? null} />
    return <>
      <small>{a.stopLoss && <>손절 {level(a.stopLoss)}</>}{a.stopLoss && a.takeProfit && ' / '}{a.takeProfit && <>익절 {level(a.takeProfit)}</>}</small>
      {a.status === 'awaiting_fill' && <small>진입 체결 대기</small>}
      {a.status === 'no_open_quantity' && <small>신규 진입 수량 없음</small>}
      {a.protectedQuantity != null && <small>감시 수량 <CompactAmount value={a.protectedQuantity} unit="" quantityStep={null} /></small>}
      {a.parentError === 'ATTACHED_EXIT_UNREPRESENTABLE' && <small>발동가 계산 불가로 남은 지정가 주문 취소</small>}
      {a.legs.map(leg => <small key={leg.conditionId}>{conditionalStatus(leg.status)} <CompactAmount value={leg.remainingQuantity ?? leg.quantity} unit="" quantityStep={null} />
        {leg.filledQuantity != null && <> / 종료 체결 <CompactAmount value={leg.filledQuantity} unit="" quantityStep={null} /></>}
        {leg.cancelledQuantity != null && <> / 종료 취소 <CompactAmount value={leg.cancelledQuantity} unit="" quantityStep={null} /></>}
        {['armed', 'triggered'].includes(leg.status) && <button type="button" className="activity-action" disabled={!!busy} onClick={() => void cancel(leg.conditionId)}>조건 취소</button>}
      </small>)}
    </>
  }
  function renderTrigger(orderId: string) {
    const trigger = triggers.get(orderId)
    return trigger && <small>{trigger === 'stop_loss' ? '손절 발동' : '익절 발동'}</small>
  }
  const history = <>
      {standalone.length > 0 &&
        <ul className="activity-records">{standalone.map(o => {
          const product = products.find(p => p.id === o.productRuleId && p.currency === o.currency)
          const price = (value: string) => <CompactAmount value={value} unit={o.currency} priceTick={product?.priceTick ?? null} />
          const triggerPrice = o.triggerPrice ?? o.triggerBid
          return <li key={o.id} className="py-2">
          <div className="arena-history-name min-w-0 text-[14px] wrap-anywhere">
            <strong>{name(o.productRuleId)}</strong>
            <small>손절 {o.stopLoss ? price(o.stopLoss) : '미설정'} / 익절 {o.takeProfit ? price(o.takeProfit) : '미설정'}</small>
          </div>
          <div className="activity-record-value text-right wrap-anywhere">{conditionalStatus(o.status)}
          <div>주문 수량 <CompactAmount value={o.monitoredQuantity} unit="" quantityStep={null} /> ({o.triggerBasis === 'executable_ask' ? '매도 호가 기준' : '매수 호가 기준'})</div>
          {o.triggerKind && <div>{o.triggerKind === 'stop_loss' ? '손절 발동' : o.triggerKind === 'take_profit' ? '익절 발동' : o.triggerKind} 가격 {triggerPrice ? price(triggerPrice) : '—'}</div>}
          {o.executionStatus && <div>{statusLabel(o.executionStatus)} (체결 <CompactAmount value={o.filledQuantity} unit="" quantityStep={product?.quantityStep ?? null} /> / 취소 <CompactAmount value={o.cancelledQuantity} unit="" quantityStep={product?.quantityStep ?? null} />)</div>}
          {o.reason && <div>{o.reason}</div>}
          {o.lastError && <div title={o.lastError}>처리 대기</div>}
          <div>만료 {arenaDate(o.expiresAt)}</div>
          {['armed', 'triggered'].includes(o.status) && <button type="button" className="feature-text-link min-h-11" disabled={!!busy} onClick={() => void cancel(o.id)}>{busy === o.id ? '취소 중' : '조건 취소'}</button>}
          </div>
        </li>})}</ul>
      }
      <TradingPageControl data={orders} label="조건 주문 페이지" />
  </>
  function cancelCondition(orderId: string) {
    return <StandaloneConditionCancel path={`${tradingPath(id)}/${suffix}/${encodeURIComponent(orderId)}`}
      known={orders.items.find(o => o.id === orderId)} revision={revision} busy={!!busy} cancel={() => void cancel(orderId)} />
  }
  return <AttachmentContext.Provider value={register}>
    {children(renderAttached, renderTrigger, (!showStandalone || !standalone.length) && !orders.loading && !orders.error && !pending, cancelCondition)}
    <div className="arena-exit-records">
      {shown && <div className="my-4 flex gap-3">
        <button type="button" className="feature-button primary whitespace-nowrap" disabled={!!busy} onClick={() => void submit()}>{busy ? '설정 중' : '조건 주문 다시 보내기'}</button>
      </div>}
      {showStandalone && history}
    </div>
  </AttachmentContext.Provider>
}

export function HistoryAttachment({ id, mode, type, orderId, revision, render }: {
  id: string; mode: ExitKind; type: string; orderId: string; revision: number
  render: (value?: AttachedExitHistory | null) => ReactNode
}) {
  const path = type === 'market' || type === 'limit'
    ? `${tradingPath(id)}/${mode}-${type === 'limit' ? 'limit-' : ''}orders/${encodeURIComponent(orderId)}` : null
  const receipt = useArenaRead<{ attachedExit?: AttachedExitHistory }>(path, true, revision, true)
  const register = useContext(AttachmentContext)
  const attachment = receipt.data?.attachedExit
  useEffect(() => {
    if (!path || !attachment) return
    register(path, attachment)
    return () => register(path)
  }, [register, path, attachment])
  return render(attachment)
}

function StandaloneConditionCancel({ path, known, revision, busy, cancel }: {
  path: string; known?: ConditionalOrder; revision: number; busy: boolean; cancel: () => void
}) {
  const query = useArenaRead<ConditionalOrder>(known ? null : path, true, revision)
  const condition = known ?? query.data
  if (!condition || !['armed', 'triggered'].includes(condition.status)) return null
  return <button type="button" className="activity-action" disabled={busy} onClick={cancel}>조건 취소</button>
}
