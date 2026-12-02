import { useRef, useState } from 'react'
import { memberApi, memberError } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { fxError, fxPendingKey, readPendingFx } from '../../lib/arena/fx'
import { terminalFailure, tradingPath } from '../../lib/arena/trading'

// Older tabs may still hold a submitted manual conversion whose response was lost.
export function PendingArenaFx({ member, id, refresh }: { member: string; id: string; refresh: () => void }) {
  const [restored] = useState(() => {
    try { return { request: readPendingFx(member, id), error: '' } }
    catch { return { request: null, error: '저장된 환전 요청을 확인할 수 없어요.' } }
  })
  const [pending, setPending] = useState(restored.request)
  const [error, setError] = useState(restored.error)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const lock = useRef(false)

  async function retry() {
    if (!pending || lock.current || authStore.getSnapshot().user?.member.id !== member) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await memberApi(`${tradingPath(id)}/conversions`, { method: 'POST', body: pending.body })
      sessionStorage.removeItem(fxPendingKey(member, id))
      setPending(null)
      setDone(true)
      refresh()
    } catch (e) {
      if (terminalFailure(e)) {
        sessionStorage.removeItem(fxPendingKey(member, id))
        setPending(null)
      }
      setError(fxError(e) ?? memberError(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (!pending && !error && !done) return null
  return <div>
    {pending && <p>이전에 요청한 환전 결과를 확인해 주세요. <button type="button" className="feature-text-link" onClick={() => void retry()} disabled={busy}>{busy ? '확인 중…' : '같은 환전 확인·재시도'}</button></p>}
    {error && <p role="alert">{error}</p>}
    {done && <p role="status">이전 환전이 완료되었어요.</p>}
  </div>
}
