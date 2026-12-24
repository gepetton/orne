import { useEffect, useState } from 'react'
import { competitionPath, type Account, type Board, type Competition } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'

const hour = 3_600_000

function duration(ms: number) {
  const hours = Math.floor(ms / hour)
  if (hours >= 24) return `${Math.floor(hours / 24)}일 ${hours % 24}시간`
  if (hours >= 1) return `${hours}시간`
  return '1시간 미만'
}

// Contest facts come only from the contest, the board totals and the member's own rank.
export function useArenaBoardFacts(c: Competition, account: Account | null, enabled: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const own = !!account
  const path = !enabled || c.status === 'registration' ? null : `${own ? '/me' : ''}${competitionPath(c.id)}/leaderboard?limit=1`
  const query = useArenaRead<Board>(path, own, 0, true, c.status === 'running' ? 60_000 : 0)
  const board = query.data
  const mine = account && board?.mine?.participantId === account.participantId ? board.mine : null
  const valued = mine?.valuationStatus === 'available' ? mine : null
  const rank = mine?.valuationStatus === 'available' && board?.status === 'available' ? mine.rank : null
  const starts = Date.parse(c.startsAt), ends = Date.parse(c.endsAt)
  return {
    participants: board ? `참가자 ${board.eligibleCount.toLocaleString('ko-KR')}명` : null,
    mine: account && c.status !== 'registration' ? {
      rank: !board ? '—' : rank != null ? `${rank.toLocaleString('ko-KR')}위` : '평가 대기',
      total: board && rank != null ? `${board.eligibleCount.toLocaleString('ko-KR')}명 중` : null,
      returnPercent: valued?.returnPercent ?? null,
      equityKrw: valued?.equityKrw ?? null,
    } : null,
    remaining: c.status === 'running' && Number.isFinite(ends) && ends > now ? { label: '종료까지', value: duration(ends - now) }
      : c.status === 'registration' && Number.isFinite(starts) && starts > now ? { label: '시작까지', value: duration(starts - now) } : null,
  }
}
