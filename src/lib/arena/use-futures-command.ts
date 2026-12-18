import { requireEntryExitSupport } from './attached-exit'
import { useEffect, useRef, useState } from 'react'
import { placeArenaOrder } from './arena-notices'
import { authStore } from '../auth/session'
import { futuresEntrySourceIssue, type FuturesProduct, futuresKey, readFuturesCommand, type FuturesCommand, type FuturesReceipt, type FuturesOrder, type FuturesLimit, type FuturesExit } from './futures'
import { futuresFundingError } from './futures-funding'
import { terminalFailure, tradingPath } from './trading'
export function useFuturesCommand(member: string, id: string, enabled: boolean, products: FuturesProduct[], refresh: () => void) {
  const [restored] = useState(() => { try { return { pending: readFuturesCommand(member, id), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPending] = useState(restored.pending), [busy, setBusy] = useState(false), [error, setError] = useState(''), [receipt, setReceipt] = useState<FuturesReceipt | null>(null)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  async function send(command: FuturesCommand, onRejected?: (message: string) => void) {
    if (lock.current || !current() || restored.failed || (!pending && !enabled)) return false
    const c = pending ?? command
    if (c.kind !== 'exit' && !(c.kind === 'limit' && c.body.reduceOnly)) {
      const product = products.find(p => p.id === c.body.productRuleId)
      const issue = product ? futuresEntrySourceIssue(product) : '거래 가능 종목에서 주문 상품을 확인해 주세요.'
      if (issue) { setError(issue); return false }
      if (product?.executionInstrumentId?.startsWith('hyperliquid:') && !product.tradingEnabled) {
        setError('현재 신규 선물 주문을 할 수 없어요.')
        return false
      }
    }
    lock.current = true; setBusy(true); setError('')
    try { sessionStorage.setItem(futuresKey(member, id), JSON.stringify(c)); setPending(c) }
    catch { setError('주문 복구 정보를 저장하지 못했습니다.'); lock.current = false; setBusy(false); return false }
    try {
      if (c.kind !== 'exit' && c.body.attachedExit) await requireEntryExitSupport()
      const root = tradingPath(id)
      const result: FuturesReceipt = c.kind === 'market'
        ? { kind: 'market', value: await placeArenaOrder<FuturesOrder>(id, 'leverage', `${root}/leverage-orders`, c.body) }
        : c.kind === 'limit'
          ? { kind: 'limit', value: await placeArenaOrder<FuturesLimit>(id, 'leverage-limit', `${root}/leverage-limit-orders`, c.body) }
          : { kind: 'exit', value: await placeArenaOrder<FuturesExit>(id, 'position-exit', `${root}/leverage-positions/${encodeURIComponent(c.marginId)}/exits`, c.body, c.marginId) }
      sessionStorage.removeItem(futuresKey(member, id))
      if (current()) { setPending(null); setReceipt(result); refresh() }
      return true
    } catch (e) {
      const rejected = terminalFailure(e)
      if (rejected) { sessionStorage.removeItem(futuresKey(member, id)); if (current()) setPending(null) }
      if (current()) {
        const message = futuresFundingError(e)
        if (onRejected && rejected) onRejected(message)
        else setError(message)
      }
      return false
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  return { pending, busy, error, receipt, send, failed: restored.failed }
}
export type FuturesCommands = ReturnType<typeof useFuturesCommand>
