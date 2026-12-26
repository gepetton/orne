import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMemberProfile } from '../../lib/account/profile-context'
import { competitionPeriod, competitionHref, competitionStatus, tradeHref, type Page, type Participation } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { ArenaPerformanceDialog } from '../arena/ArenaPerformanceDialog'
import { MyCompetitionHistory } from './MyCompetitionHistory'
import { MyFriends } from './MyFriends'
import { ProfileAvatar } from '../../shared/ui/ProfileAvatar'
import '../../shared/ui/feature-layout.css'
import { arenaPath } from '../../lib/site/page-paths'
import './my-page.css'
export function MyPage({ signedIn }: { signedIn: boolean }) {
  const profile = useMemberProfile()
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const [performance, setPerformance] = useState<{ competition: Pick<Participation, 'id' | 'name' | 'timeZone'>; memberId: string | undefined } | null>(null)
  const cursor = cursors.at(-1)
  const query = useArenaRead<Page<Participation>>(signedIn ? `/me/competitions?limit=10${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}` : null, true)
  const nextCursor = query.data?.nextCursor
  if (!signedIn) return <div className="feature-page my-page w-full"><div className="feature-heading gap-5"><h1>내 활동</h1></div><div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>참가한 대회와 내 성적을 한곳에서</h2><Link className="feature-button primary whitespace-nowrap" to="/login" state={{ returnTo: '/me' }}>로그인</Link></div></div>
  return <div className="feature-page my-page w-full"><div className="feature-heading gap-5"><h1>내 활동</h1></div><section className="my-identity flex items-center gap-4" aria-label="내 프로필"><ProfileAvatar profile={{ name: profile.profile?.nickname || '나' }} /><div><h2>{profile.profile?.nickname || '나'}</h2><p>내 월간 대회 기록</p></div></section>
    <div className="my-layout [align-items:start]"><section className="my-main" aria-label="참가한 대회"><div className="feature-section-heading"><h2>참가한 대회</h2><button className="feature-text-link" onClick={query.reload}>새로고침</button></div>
      {query.loading ? null : query.error ? <p role="alert">{query.error} <button onClick={query.reload}>다시 시도</button></p> : !query.data?.items.length ? <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h3>참가한 대회가 없어요</h3><Link to={arenaPath} className="feature-button whitespace-nowrap">이번 달 대회 보기</Link></div> : <>{query.data.items.map(c => <article key={c.id} className="my-contest-row [box-shadow:0_2px_12px_color-mix(in_srgb,var(--orne-brand-graphite)_6%,transparent)] [background:var(--ob-feature-card)] dark:[box-shadow:none]"><div className="my-contest-overview items-center gap-6"><div className="my-contest-name"><span className="my-contest-status">{competitionStatus(c.status)}</span><h3><Link to={competitionHref(c.id)}>{c.name}</Link></h3><p>{competitionPeriod(c.startsAt, c.endsAt, c.timeZone)}</p></div></div><div className="my-contest-actions items-center gap-5">{c.participantStatus === 'funded' && ['running', 'finished'].includes(c.status) && <button className="feature-text-link" onClick={() => setPerformance({ competition: c, memberId: query.memberId })}>성과 보기</button>}<Link className="feature-text-link" to={`${competitionHref(c.id)}&view=leaderboard`}>리더보드</Link><Link className="feature-button whitespace-nowrap" to={tradeHref(c.id)}>{c.status === 'finished' ? '최종 기록' : '내 계좌'}</Link></div></article>)}<nav className="leaderboard-pagination mt-4 items-center" aria-label="내 대회 기록 페이지"><button disabled={cursors.length === 1} onClick={() => setCursors(v => v.slice(0, -1))}>이전</button><button disabled={!query.data.nextCursor} onClick={() => { if (nextCursor != null) setCursors(v => [...v, nextCursor]) }}>다음</button></nav></>}
    <MyCompetitionHistory onSelect={(competition, memberId) => setPerformance({ competition, memberId })} /></section><aside className="my-side"><MyFriends /></aside></div>
    {performance && performance.memberId === query.memberId && <ArenaPerformanceDialog key={`${performance.memberId}:${performance.competition.id}`} competition={performance.competition} onClose={() => setPerformance(null)} />}
  </div>
}
