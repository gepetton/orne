import { Link } from 'react-router-dom'
import { arenaPercent, competitionHref } from '../../lib/arena/api'
import { useFriends } from '../friends/friends-context'
import { haltedRankNote, haltedSettlementNote } from '../../lib/trading/halt'

export function MyFriends() {
  const { summary, incomingCount, competition, board, loading, error, boardLoading, boardError, refresh } = useFriends()
  return <section className="my-friends-panel" aria-label="친구">
    <header><h2>친구 <span>{summary?.friends ?? '—'}</span></h2><Link to="/friends">전체 보기</Link></header>
    {loading ? null : error && <p role="alert">{error} <button onClick={() => void refresh()}>다시 시도</button></p>}
    <p className="my-friends-subtitle">{competition?.name || '이번 달 대회'} · 친구 순위</p>
    {boardLoading ? null : boardError ? <p role="alert">{boardError} <button onClick={() => void refresh()}>다시 시도</button></p> : <>
      <div className="my-friends-people">{board?.items.slice(0, 4).map(friend => <div className="my-friend-row items-center gap-3" key={friend.memberId}>
        <span className="participant-avatar inline-flex items-center justify-center align-middle" aria-hidden="true">{friend.nickname?.[0] || '?'}</span><span className="my-friend-name min-w-0"><strong>{friend.nickname || '닉네임 비공개'}</strong><small>{friend.rank == null ? '평가 대기' : `${friend.rank}위`}</small></span><b className={Number(friend.returnPercent) > 0 ? 'feature-up' : Number(friend.returnPercent) < 0 ? 'feature-down' : ''}>{arenaPercent(friend.returnPercent)}</b>
      </div>)}</div>
      {!competition && <p className="my-friends-context">현재 공개된 월간 대회가 없어요.</p>}
      {competition && !board?.items.length && <p className="my-friends-context">표시할 친구 순위가 없어요.</p>}
      {board?.provisional && <p className="my-friends-context">평가 가능한 자산을 기준으로 한 잠정 순위예요.</p>}
      {board?.pendingReason === 'MARKET_HALTED' ? <p className="my-friends-context">{haltedSettlementNote}</p>
        : board?.haltedQuoteAt && <p className="my-friends-context">{haltedRankNote}</p>}
    </>}
    <div className="my-friends-links gap-3 text-(--orne-brand-steel)"><Link to="/friends?view=find">친구 찾기</Link>{incomingCount > 0 && <Link to="/friends?view=requests">받은 요청 {incomingCount}</Link>}</div>
    {competition && <Link className="my-friend-invite" to={`${competitionHref(competition.id)}&view=leaderboard&filter=friends`}>친구 순위 보기</Link>}
  </section>
}
