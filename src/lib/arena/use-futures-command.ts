import { requireEntryExitSupport } from './attached-exit'
import { useEffect, useRef, useState } from 'react'
import { placeArenaOrder, useArenaCommandConfirmed } from './arena-notices'
import { authStore } from '../auth/session'
import { futuresEntrySourceIssue, type FuturesProduct, futuresKey, readFuturesCommand, type FuturesCommand, type FuturesReceipt, type FuturesOrder, type FuturesLimit, type FuturesExit } from './futures'
import { futuresFundingError } from './futures-funding'
import { tradingPath } from './trading'
import { orderFailure, sendUntilKnown } from '../account/order-outcome'
import { formatTradeQuantity } from '../trading-format'

const pendingIsExit = (command: FuturesCommand) => command.kind === 'exit' || (command.kind === 'limit' && command.body.reduceOnly)
/** Label for the button that resends a request whose result is still unknown. */
export const futuresRetryLabel = (command: FuturesCommand) => pendingIsExit(command) ? '포지션 종료 다시 보내기' : '선물 주문 다시 보내기'
export function useFuturesCommand(member: string, id: string, enabled: boolean, products: FuturesProduct[], refresh: () => void, notify: (message: string, tone?: 'info' | 'error', duration?: number) => void) {
  const [restored] = useState(() => { try { return { pending: readFuturesCommand(member, id), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPending] = useState(restored.pending), [busy, setBusy] = useState(false), [receipt, setReceipt] = useState<FuturesReceipt | null>(null)
  // The broken record cannot be resent; rereading the history and dropping it unlocks the ticket.
  const [failed, setFailed] = useState(restored.failed)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (restored.pending) notify(`이전 ${restored.pending.label} 요청(수량 ${formatTradeQuantity(restored.pending.body.quantity)}계약)의 결과를 아직 확인하지 못했어요. ${futuresRetryLabel(restored.pending)}를 눌러 주세요.`, 'info', 6000)
  }, [restored.pending, notify])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  const drop = () => { try { sessionStorage.removeItem(futuresKey(member, id)) } catch { /* nothing stored */ } }
  useArenaCommandConfirmed(id, pending?.body.clientKey, () => {
    if (lock.current || !current() || !pending) return
    drop(); setPending(null); refresh()
    notify(pendingIsExit(pending) ? '포지션 종료가 접수됐어요.' : '선물 주문이 접수됐어요.', 'info')
  })
  function recheck() {
    drop(); setFailed(false); refresh()
    notify('주문 내역을 새로 불러왔어요. 이전 주문은 주문 내역에서 볼 수 있어요.', 'info')
  }
  async function send(command: FuturesCommand, onRejected?: (message: string) => void): Promise<FuturesReceipt | false> {
    if (lock.current || !current() || failed || (!pending && !enabled)) return false
    const c = pending ?? command
    if (c.kind !== 'exit' && !(c.kind === 'limit' && c.body.reduceOnly)) {
      const product = products.find(p => p.id === c.body.productRuleId)
      const issue = product ? futuresEntrySourceIssue(product) : '거래 가능 종목에서 주문 상품을 확인해 주세요.'
      if (issue) { notify(issue); return false }
      if (product?.executionInstrumentId?.startsWith('hyperliquid:') && !product.tradingEnabled) {
        notify('현재 신규 선물 주문을 할 수 없어요.')
        return false
      }
    }
    const resend = !!pending
    lock.current = true; setBusy(true)
    // Without storage the retry still works in this tab; only a reload loses it.
    try { sessionStorage.setItem(futuresKey(member, id), JSON.stringify(c)) } catch { /* kept in memory */ }
    setPending(c)
    try {
      if (c.kind !== 'exit' && c.body.attachedExit) await requireEntryExitSupport()
      const root = tradingPath(id)
      const result: FuturesReceipt = await sendUntilKnown(async () => c.kind === 'market'
        ? { kind: 'market', value: await placeArenaOrder<FuturesOrder>(id, 'leverage', `${root}/leverage-orders`, c.body) }
        : c.kind === 'limit'
          ? { kind: 'limit', value: await placeArenaOrder<FuturesLimit>(id, 'leverage-limit', `${root}/leverage-limit-orders`, c.body) }
          : { kind: 'exit', value: await placeArenaOrder<FuturesExit>(id, 'position-exit', `${root}/leverage-positions/${encodeURIComponent(c.marginId)}/exits`, c.body, c.marginId) }, resend, current)
      drop()
      if (current()) { setPending(null); setReceipt(result); refresh() }
      return result
    } catch (thrown) {
      const { error: e, outcome } = orderFailure(thrown, resend)
      if (outcome === 'accepted') {
        drop()
        if (current()) { setPending(null); refresh(); notify('이미 접수된 요청이에요. 주문 내역을 새로 불러왔어요.', 'info') }
        return false
      }
      const rejected = outcome === 'rejected'
      if (rejected) { drop(); if (current()) setPending(null) }
      if (current()) {
        const message = futuresFundingError(e)
        if (onRejected && rejected) onRejected(message)
        else notify(rejected ? message : `${message} ${futuresRetryLabel(c)}를 눌러 결과를 확인해 주세요.`)
      }
      return false
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  return { pending, busy, receipt, send, notify, failed, recheck }
}
export type FuturesCommands = ReturnType<typeof useFuturesCommand>
