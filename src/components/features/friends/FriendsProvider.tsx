/* eslint-disable react-hooks/exhaustive-deps -- The numeric generation ref is deliberately invalidated on cleanup, not a DOM ref. */
/* eslint-disable react/set-state-in-effect -- Reset loading and stale results when the external API request changes. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { memberApi, memberError } from '../../../lib/account/api'
import { getFriendBoard, type Competition, type FriendBoard, type FriendSummary } from './friends-api'
import { FriendsContext } from './friends-context'
export function FriendsProvider({ memberId, children }: { memberId: string | null; children: ReactNode }) {
  const [summary, setSummary] = useState<FriendSummary | null>(null)
  const [loading, setLoading] = useState(!!memberId)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [competition, setCompetition] = useState<Competition | null>(null)
  const [board, setBoard] = useState<FriendBoard | null>(null)
  const [boardLoading, setBoardLoading] = useState(!!memberId)
  const [boardError, setBoardError] = useState('')
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    if (!memberId) return
    const version = ++generation.current
    setRevision(value => value + 1); setLoading(true); setError(''); setBoardLoading(true); setBoardError('')
    await Promise.all([
      memberApi<FriendSummary>('/me/friends-summary').then(value => { if (version === generation.current) setSummary(value) })
        .catch(e => { if (version === generation.current) { setSummary(null); setError(memberError(e)) } })
        .finally(() => { if (version === generation.current) setLoading(false) }),
      (async () => {
        const current = await memberApi<{ competition: Competition | null }>('/competitions/current')
        const next = current.competition?.status === 'running' ? await getFriendBoard(current.competition.id) : null
        if (version === generation.current) { setCompetition(current.competition); setBoard(next) }
      })().catch(e => { if (version === generation.current) { setBoard(null); setCompetition(null); setBoardError(memberError(e)) } })
        .finally(() => { if (version === generation.current) setBoardLoading(false) }),
    ])
  }, [memberId])
  useEffect(() => { void refresh(); const focus = () => { void refresh() }; window.addEventListener('focus', focus)
    return () => { generation.current++; window.removeEventListener('focus', focus) }
  }, [refresh])
  return <FriendsContext value={{ enabled: !!memberId, summary, incomingCount: summary?.incoming || 0, revision, loading, error, refresh, competition, board, boardLoading, boardError }}>{children}</FriendsContext>
}
