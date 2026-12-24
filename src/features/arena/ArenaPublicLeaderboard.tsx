import { useState, useRef, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { arenaNumber, arenaPercent, competitionHref, competitionPath, type Board, type Competition, type Rank } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { ArenaPublicInvestments } from './ArenaPublicInvestments'
import { haltedRankNote, haltedSettlementNote } from '../../lib/trading/halt'

const evaluationClock = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function ArenaPublicLeaderboard({ competition, signedIn, friends = false, kind = 'all', mineId, filter, facts = [] }: { competition: Competition; signedIn: boolean; friends?: boolean; kind?: 'all' | 'bot'; mineId?: string | null; filter?: ReactNode; facts?: { text: string | null; strong?: boolean }[] }) {
  const [offsets, setOffsets] = useState([0])
  const [selected, setSelected] = useState<Rank | null>(null)
  const participantTrigger = useRef<HTMLButtonElement | null>(null)
  const offset = offsets.at(-1) || 0
  const pollMs = competition.status === 'running' ? 15_000 : 0
  const query = useArenaRead<Board>(competition.status === 'registration' || (friends && !signedIn) ? null : `${friends ? '/me' : ''}${competitionPath(competition.id)}/${friends ? 'friends-leaderboard' : 'leaderboard'}?limit=10&offset=${offset}${!friends && kind === 'bot' ? '&kind=bot' : ''}`, friends, 0, false, pollMs)
  function openParticipant(event: MouseEvent<HTMLTableRowElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!(event.target instanceof Element) || event.target.closest('a, button') || window.getSelection()?.toString()) return
    const trigger = event.currentTarget.querySelector<HTMLButtonElement>('button[data-participant-trigger]')
    trigger?.focus()
    trigger?.click()
  }
  function closeParticipant() {
    setSelected(null)
    const trigger = participantTrigger.current
    requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus() })
  }
  const head = (evaluatedAt?: string | null) => {
    const at = Date.parse(evaluatedAt ?? '')
    const shown = facts.filter(fact => fact.text)
    return <div className="arena-board-head">{filter}{(shown.length > 0 || Number.isFinite(at)) && <p className="leaderboard-caption arena-board-meta">
      {shown.map(fact => <span key={fact.text} className={fact.strong ? 'arena-board-meta-strong' : undefined}>{fact.text}</span>)}
      {Number.isFinite(at) && <time dateTime={evaluatedAt ?? undefined}>{evaluationClock.format(at)} 기준</time>}
    </p>}</div>
  }
  if (competition.status === 'registration') return <>{head()}<p className="feature-empty text-center [background:var(--ob-feature-panel)]">대회 시작 후 순위가 표시됩니다.</p></>
  if (friends && !signedIn) return <>{head()}<p className="feature-empty text-center [background:var(--ob-feature-panel)]"><Link to="/login" state={{ returnTo: `${competitionHref(competition.id)}&filter=friends` }}>로그인하고 친구 순위 보기</Link></p></>
  if (query.loading) return head()
  if (query.error) return <>{head()}<p role="alert">{query.error} <button className="feature-button whitespace-nowrap" onClick={query.reload}>다시 시도</button></p></>
  const board = query.data
  const count = board?.items.length ?? 0
  const first = (offset + 1).toLocaleString('ko-KR')
  const last = (offset + count).toLocaleString('ko-KR')
  const range = count === 1 ? `${first}번째` : `${first}–${last}명`
  return <>
    {head(board?.evaluatedAt)}
    {board?.pendingReason === 'MARKET_HALTED' ? <p role="status" className="leaderboard-caption">{haltedSettlementNote}</p>
      : board?.status !== 'available' && <p role="status" className="leaderboard-caption">일부 평가가 완료되지 않았어요. 확인되지 않은 순위와 수익률은 표시하지 않습니다.</p>}
    {board?.haltedQuoteAt && board.pendingReason !== 'MARKET_HALTED' && <p className="leaderboard-caption">{haltedRankNote}</p>}
    <div className="arena-ranking-table overflow-x-auto"><table className="feature-table leaderboard [font-variant-numeric:tabular-nums]"><caption className="sr-only">{competition.name} {friends ? '친구 ' : kind === 'bot' ? 'AI ' : ''}순위</caption><thead><tr><th scope="col">순위</th><th scope="col">닉네임</th><th scope="col">수익률</th><th scope="col">평가금액</th><th scope="col">보유 종목</th></tr></thead>
      <tbody>{board?.items.map(row => <tr key={row.participantId} className="interactive-data-row" data-podium={row.rank != null && row.rank <= 3 ? '' : undefined} data-mine={mineId && row.participantId === mineId ? '' : undefined} onClick={openParticipant}><td>{row.rank ?? '평가 대기'}</td><td>{row.nickname || (row.kind === 'bot' ? 'AI 참가자' : '닉네임 비공개')}{row.kind === 'bot' && <span className="feature-tag">AI</span>}{mineId && row.participantId === mineId && <span className="feature-tag arena-mine-tag">나</span>}</td><td className={`arena-return ${row.returnPercent != null && Number(row.returnPercent) > 0 ? 'feature-up' : row.returnPercent != null && Number(row.returnPercent) < 0 ? 'feature-down' : ''}`}>{arenaPercent(row.returnPercent)}</td><td>{row.equityKrw == null ? '—' : `${arenaNumber(row.equityKrw, 0)}원`}</td><td><button data-participant-trigger className="feature-text-link" aria-haspopup="dialog" aria-label={`${row.nickname || (row.kind === 'bot' ? 'AI 참가자' : '참가자')} 보유 종목 보기`} onClick={event => { participantTrigger.current = event.currentTarget; setSelected(row) }}>보기</button></td></tr>)}</tbody>
    </table></div>
    {!board?.items.length && <p className="feature-empty text-center [background:var(--ob-feature-panel)]">{friends ? '표시할 친구 순위가 없어요.' : kind === 'bot' ? '표시할 AI 참가자가 없어요.' : '아직 표시할 순위가 없어요.'}</p>}
    <div className="leaderboard-footer"><nav className="leaderboard-pagination items-center" aria-label={friends ? '친구 순위 페이지' : '리더보드 페이지'}>
      <button disabled={offsets.length === 1} onClick={() => setOffsets(v => v.slice(0, -1))}>이전</button>
      {board && count > 0 && <span className="leaderboard-range">
        {friends ? '친구 ' : kind === 'bot' ? 'AI ' : `전체 ${board.eligibleCount.toLocaleString('ko-KR')}명 중 `}{range}
      </span>}
      <button disabled={board?.nextOffset == null} onClick={() => { const next = board?.nextOffset; if (next != null) setOffsets(v => [...v, next]) }}>다음</button>
    </nav></div>
    {selected && <ArenaPublicInvestments key={`${competition.id}:${selected.participantId}`} competitionId={competition.id} participant={selected} onClose={closeParticipant} />}
  </>
}
