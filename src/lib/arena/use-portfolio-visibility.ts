import { useEffect, useRef, useState } from 'react'
import { memberApi } from '../account/api'
import { arenaError, competitionPath, type Visibility } from './api'
import { useArenaRead } from './use-arena'
import { authStore } from '../auth/session'

export function usePortfolioVisibility(competitionId: string | null) {
  const path = competitionId ? `/me${competitionPath(competitionId)}/investment-visibility` : null
  const query = useArenaRead<Visibility>(path, true, 0, true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  async function toggle() {
    if (lock.current || !path || query.loading || query.error || !query.data) return
    lock.current = true; setBusy(true); setError('')
    const owner = query.memberId
    const current = () => alive.current && owner === authStore.getSnapshot().user?.member.id
    try {
      await memberApi<Visibility>(path, { method: 'PUT', body: { holdingsPublic: !query.data.holdingsPublic } })
      if (current()) query.reload()
    } catch (e) { if (current()) { setError(`${arenaError(e)} 현재 공개 상태를 다시 확인합니다.`); query.reload() } }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  return {
    checked: query.data?.holdingsPublic ?? false,
    disabled: busy || query.loading || !!query.error || !query.data,
    error: error || query.error,
    retry: () => { setError(''); query.reload() },
    toggle,
  }
}
