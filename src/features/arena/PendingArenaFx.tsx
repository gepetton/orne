import { useEffect, useRef, useState } from 'react'
import { memberApi, memberError } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { fxError, fxPendingKey, readPendingFx } from '../../lib/arena/fx'
import { tradingPath } from '../../lib/arena/trading'
import { orderFailure, sendUntilKnown } from '../../lib/account/order-outcome'
import { useToast } from '../../shared/ui/Toast'
import { useArenaCommandConfirmed } from '../../lib/arena/arena-notices'

// Older tabs may still hold a submitted manual conversion whose response was lost.
export function PendingArenaFx({ member, id, refresh }: { member: string; id: string; refresh: () => void }) {
  const [restored] = useState(() => {
    try { return { request: readPendingFx(member, id), error: false } }
    catch { return { request: null, error: true } }
  })
  const [pending, setPending] = useState(restored.request)
  const [busy, setBusy] = useState(false)
  const [showToast] = useToast()
  const lock = useRef(false)

  const drop = () => { try { sessionStorage.removeItem(fxPendingKey(member, id)) } catch { /* nothing stored */ } }
  useEffect(() => {
    // A broken record cannot be resent: drop it, and the balances show what the server holds.
    if (restored.error) { try { sessionStorage.removeItem(fxPendingKey(member, id)) } catch { /* nothing stored */ } }
    else if (restored.request) showToast('이전에 요청한 환전의 결과를 아직 확인하지 못했어요. 환전 결과 확인을 눌러 주세요.', 'info', 6000)
  }, [restored, member, id, showToast])

  const committed = useArenaCommandConfirmed(id, pending?.body.clientKey, () => {
    if (lock.current || authStore.getSnapshot().user?.member.id !== member) return
    drop(); setPending(null); refresh()
    showToast('이전 환전이 완료되었어요.', 'info')
  })

  async function retry() {
    if (!pending || lock.current || authStore.getSnapshot().user?.member.id !== member) return
    lock.current = true
    setBusy(true)
    try {
      await sendUntilKnown(() => memberApi(`${tradingPath(id)}/conversions`, { method: 'POST', body: pending.body }), true, () => !committed(pending.body.clientKey))
      drop()
      setPending(null)
      showToast('이전 환전이 완료되었어요.', 'info')
      refresh()
    } catch (thrown) {
      if (committed(pending.body.clientKey)) { drop(); setPending(null); refresh(); showToast('이전 환전이 완료되었어요.', 'info'); return }
      const { error: e, outcome } = orderFailure(thrown, true)
      if (outcome !== 'unknown') { drop(); setPending(null); refresh() }
      const message = fxError(e) ?? memberError(e)
      showToast(outcome === 'accepted' ? '이전 환전은 이미 처리됐어요. 잔액을 새로 불러왔어요.'
        : outcome === 'rejected' ? message : `${message} 환전 결과 확인을 다시 눌러 주세요.`)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return pending && <div><button type="button" className="feature-button whitespace-nowrap" onClick={() => void retry()} disabled={busy}>{busy ? '확인 중' : '환전 결과 확인'}</button></div>
}
