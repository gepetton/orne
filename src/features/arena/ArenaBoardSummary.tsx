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

// Facts above the leaderboard come only from the contest, the board totals and the member's own rank.
export function ArenaBoardSummary({ competition: c, account }: { competition: Competition; account: Account | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const own = !!account
  const path = c.status === 'registration' ? null : `${own ? '/me' : ''}${competitionPath(c.id)}/leaderboard?limit=1`
  const query = useArenaRead<Board>(path, own, 0, true, c.status === 'running' ? 60_000 : 0)
  const board = query.data
  const mine = account && board?.mine?.participantId === account.participantId ? board.mine : null
  const rank = mine?.valuationStatus === 'available' && board?.status === 'available' ? mine.rank : null
  const starts = Date.parse(c.startsAt), ends = Date.parse(c.endsAt)
  const facts: { label: string; value: string }[] = []
  if (board) facts.push({ label: '참가자', value: `${board.eligibleCount.toLocaleString('ko-KR')}명` })
  if (c.status === 'running' && Number.isFinite(ends) && ends > now) facts.push({ label: '남은 기간', value: duration(ends - now) })
  if (c.status === 'registration' && Number.isFinite(starts) && starts > now) facts.push({ label: '시작까지', value: duration(starts - now) })
  if (account && board) facts.push({ label: '내 순위', value: rank != null ? `${rank.toLocaleString('ko-KR')}위` : '평가 대기' })
  if (!facts.length) return null
  return <dl className="arena-board-summary" aria-label="대회 요약">
    {facts.map(fact => <div key={fact.label} data-mine={fact.label === '내 순위' ? '' : undefined}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
  </dl>
}
