import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { competitionPeriod, arenaNumber, arenaPercent, accountPath, competitionHref, competitionStatus, tradeHref, type Account, type Competition } from '../../lib/arena/api'
import { useArenaRead, useCompetition } from '../../lib/arena/use-arena'
import { capitalLabel } from '../../lib/currency'
import { ArenaAdmission } from './ArenaAdmission'
import { ArenaPublicLeaderboard } from './ArenaPublicLeaderboard'
import { ArenaRules } from './ArenaRules'
import { useArenaBoardFacts } from './arena-board-facts'
import '../../shared/ui/feature-layout.css'
import { arenaPath, arenaTradePath } from '../../lib/site/page-paths'
import './arena-page.css'

export function CompetitionsPage({ signedIn, backgroundOnly = false }: { signedIn: boolean; backgroundOnly?: boolean }) {
  const [params] = useSearchParams()
  const selected = params.get('contest')
  const query = useCompetition(selected)
  if (!backgroundOnly && ['trade', 'portfolio'].includes(params.get('view') || '')) return <Navigate replace to={selected ? tradeHref(selected) : arenaTradePath} />
  return <div className="feature-page arena-page w-full">
    <h1 className="sr-only">Arena</h1>
    {query.loading ? null : query.error ? <div className="feature-empty text-center [background:var(--ob-feature-panel)]" role="alert"><p>{query.error}</p><button className="feature-button whitespace-nowrap" onClick={query.reload}>다시 시도</button> <Link to={arenaPath}>현재 대회 보기</Link></div> : query.competition ? <ArenaWorkspace key={`${query.competition.id}:${query.memberId ?? 'public'}`} competition={query.competition} signedIn={signedIn} /> : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>현재 공개된 월간 대회가 없어요.</h2><p>대회가 공개되면 여기에서 참가할 수 있어요.</p></div>}
  </div>
}
function ArenaWorkspace({ competition: c, signedIn }: { competition: Competition; signedIn: boolean }) {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'rules' ? 'rules' : 'leaderboard'
  const filter = params.get('filter') === 'friends' ? 'friends' : params.get('filter') === 'bot' ? 'bot' : 'all'
  const friends = filter === 'friends'
  const account = useArenaRead<Account | null>(signedIn ? accountPath(c.id) : null, true)
  const arenaEntry = signedIn && !params.has('contest') && !params.has('view') && !params.has('filter')
  const facts = useArenaBoardFacts(c, account.data ?? null, !(signedIn && account.loading) && !(arenaEntry && account.data))
  if (arenaEntry && account.loading) return null
  if (arenaEntry && account.data) return <Navigate replace to={tradeHref(c.id)} />
  return <section className="arena-workspace min-w-0" aria-labelledby="arena-contest-title">
    <header className="arena-feature-banner relative overflow-hidden text-[white] [background:var(--orne-surface-52)]"><div className="arena-banner-copy min-w-0"><span className="arena-status">{competitionStatus(c.status)}</span><h2 id="arena-contest-title">{c.name.replace(/월간 대회$/, '월간 모의매매대회')}</h2><div className="arena-banner-facts text-(--orne-text-09)"><span>{competitionPeriod(c.startsAt, c.endsAt, c.timeZone)}</span><span>시작 자금 {capitalLabel(c.initialCapital, c.initialCurrency)}</span></div></div><img src="/assets/arena/human-ai-duel.jpg" alt="" /><div className="arena-banner-actions">{facts.remaining && <p className="arena-banner-remaining"><span>{facts.remaining.label}</span> <strong>{facts.remaining.value}</strong></p>}<ArenaAdmission competition={c} signedIn={signedIn} account={account} banner
      onJoined={arenaEntry ? () => setParams({ contest: c.id }, { replace: true }) : undefined} /></div></header>
    <nav className="arena-content-tabs flex items-center gap-6.75" aria-label="대회 내용">{[{ id: 'leaderboard', label: '리더보드' }, { id: 'rules', label: '대회 규칙' }].map(tab => <Link key={tab.id} to={`${competitionHref(c.id)}&view=${tab.id}${filter !== 'all' ? `&filter=${filter}` : ''}`} state={{ preserveScroll: true }} aria-current={view === tab.id ? 'page' : undefined}>{tab.label}</Link>)}</nav>
    <div className="arena-content min-h-92.5">{view === 'rules' ? <ArenaRules competition={c} /> : <>
      {facts.mine && <dl className="arena-my-standing" aria-label="내 대회 현황">
        <div><dt>내 순위{facts.mine.total && ` (${facts.mine.total})`}</dt><dd>{facts.mine.rank}</dd></div>
        <div><dt>수익률</dt><dd className={Number(facts.mine.returnPercent) > 0 ? 'feature-up' : Number(facts.mine.returnPercent) < 0 ? 'feature-down' : undefined}>{arenaPercent(facts.mine.returnPercent)}</dd></div>
        <div><dt>평가금액</dt><dd>{facts.mine.equityKrw == null ? '—' : `${arenaNumber(facts.mine.equityKrw, 0)}원`}</dd></div>
      </dl>}
      <ArenaPublicLeaderboard key={`${c.id}:${filter}`} competition={c} signedIn={signedIn} friends={friends} kind={filter === 'bot' ? 'bot' : 'all'} mineId={account.data?.participantId}
        facts={[{ text: facts.participants }]}
        filter={<div className="arena-board-filters"><div className="arena-board-filter" role="group" aria-label="참가자 필터">{[{ id: 'all', label: '전체' }, { id: 'bot', label: 'AI' }, { id: 'friends', label: '친구' }].map(option => <button key={option.id} type="button" aria-pressed={filter === option.id} onClick={() => { const next = new URLSearchParams(params); next.set('filter', option.id); setParams(next, { replace: true, state: { preserveScroll: true } }) }}>{option.label}</button>)}</div>
          {friends && signedIn ? <Link to="/friends?view=find" className="feature-text-link arena-friend-find">친구 찾기</Link> : null}</div>} />
    </>}</div><p className="arena-disclosure">실제 자금을 사용하지 않는 모의매매입니다.</p>
  </section>
}
