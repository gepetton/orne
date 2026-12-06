import { useState } from 'react'
import Decimal from 'decimal.js'
import { arenaDate, competitionPeriod, arenaNumber, arenaPercent } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'

type CompetitionResult = {
  competitionId: string; name: string; startsAt: string; endedAt: string; timeZone: string
  initialCapital: string; finalCash: string; totalPnl: string; returnPercent: string
  rank: number; participantCount: number; settledAt: string; reportingCurrency: 'KRW'
}
type ResultsPage = { items: CompetitionResult[]; nextCursor: string | null }
type ResultSelection = { id: string; name: string; timeZone: string }

/** Completed settlements only; no example performance or sum of independent monthly returns. */
export function MyCompetitionHistory({ onSelect }: { onSelect: (result: ResultSelection, memberId: string | undefined) => void }) {
  const [month, setMonth] = useState(''), [view, setView] = useState('records'), [sort, setSort] = useState('latest'), [cursors, setCursors] = useState<(string | null)[]>([null])
  const params = new URLSearchParams({ limit: '10', sort })
  const cursor = cursors.at(-1)
  if (cursor) params.set('after', cursor)
  if (month) params.set('month', month)
  const query = useArenaRead<ResultsPage>(`/me/competition-results?${params}`, true)
  const nextCursor = query.data?.nextCursor
  const results = query.data?.items ?? []
  const max = results.reduce((value, r) => r.returnPercent == null ? value : Decimal.max(value, new Decimal(r.returnPercent).abs()), new Decimal(1))
  const select = (r: CompetitionResult) => { onSelect({ id: r.competitionId, name: r.name, timeZone: r.timeZone }, query.memberId) }
  const reset = () => { setMonth(''); setSort('latest'); setCursors([null]) }
  return <section className="my-history" aria-label="지난 대회 기록">
    <div className="feature-section-heading"><div><h2>지난 월간 대회</h2><p>종료 정산이 확정된 내 성과를 비교해 보세요.</p></div><button className="feature-text-link" onClick={query.reload}>기록 새로고침</button></div>
    <div className="history-toolbar items-center gap-4"><div className="feature-segment history-view [background:var(--ob-feature-well)]" role="group" aria-label="기록 보기 방식">{([['records', '기록'], ['compare', '성과 비교']] as const).map(([key, label]) => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
      <div className="history-selects gap-2"><label>대회 시작 월 <input className="feature-input" type="month" aria-label="대회 시작 월" value={month} onChange={e => { setMonth(e.target.value); setCursors([null]) }} /></label><label><span className="sr-only">기록 정렬</span><select aria-label="기록 정렬" value={sort} onChange={e => { setSort(e.target.value); setCursors([null]) }}><option value="latest">최근 순</option><option value="return">수익률 순</option></select></label>{month && <button className="feature-text-link" onClick={reset}>전체 기간</button>}</div>
    </div>
    {query.loading ? null : query.error ? <p role="alert">{query.error} <button className="feature-text-link" onClick={query.reload}>기록 다시 확인</button></p> : !results.length ? <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h3>{month ? '해당 월의 종료 기록이 없어요' : '아직 종료된 대회 기록이 없어요'}</h3>{month && <button className="feature-button whitespace-nowrap" onClick={reset}>전체 기간 보기</button>}</div> : <>
      {view === 'records' ? <table className="feature-table my-history-table [font-variant-numeric:tabular-nums]"><thead><tr><th>대회 / 기간</th><th>최종 순위</th><th>원화 평가금액</th><th>수익률</th></tr></thead><tbody>{results.map(r => <tr key={r.competitionId} onClick={() => select(r)}><td><button className="history-title" onClick={e => { e.stopPropagation(); select(r) }}>{r.name}</button><small>{competitionPeriod(r.startsAt, r.endedAt, r.timeZone)}</small></td><td>{r.rank == null ? '—' : `${r.rank}위`}<small>{r.participantCount == null ? '' : `${r.participantCount}명 중`}</small></td><td title={r.finalCash ?? undefined}>{arenaNumber(r.finalCash, 0)} KRW</td><td title={r.returnPercent ?? undefined} className={r.returnPercent == null ? '' : new Decimal(r.returnPercent).gte(0) ? 'feature-up' : 'feature-down'}>{arenaPercent(r.returnPercent)}</td></tr>)}</tbody></table> : <div className="history-performance" aria-label="현재 페이지 월별 성과 비교">
        <p className="feature-footnote">현재 페이지의 대회별 수익률</p>
        {results.map(r => {
          const value = new Decimal(r.returnPercent ?? '0'), width = value.abs().div(max).mul(50).toNumber()
          return <button key={r.competitionId} className="performance-row grid-cols-[210px_minmax(0,1fr)_65px]" onClick={() => select(r)} aria-label={`${r.name} ${r.returnPercent == null ? '결과 확인 중' : arenaPercent(r.returnPercent)} 결과 보기`}><span>{r.name}<small>{arenaDate(r.endedAt, r.timeZone)} 종료</small></span><span className="performance-track relative block h-8.5 [background:linear-gradient(90deg,transparent_49.8%,var(--orne-surface-19)_49.8%,var(--orne-surface-19)_50.2%,transparent_50.2%)]" aria-hidden="true">{r.returnPercent != null && <i style={{ left: `${value.lt(0) ? 50 - width : 50}%`, width: `${width}%` }} className={value.lt(0) ? 'negative' : 'positive'} />}</span><strong title={r.returnPercent ?? undefined} className={r.returnPercent == null ? '' : value.lt(0) ? 'feature-down' : 'feature-up'}>{arenaPercent(r.returnPercent)}</strong></button>
        })}
      </div>}
      <nav className="leaderboard-pagination mt-4 items-center" aria-label="지난 대회 기록 페이지"><button disabled={cursors.length === 1} onClick={() => setCursors(v => v.slice(0, -1))}>이전</button><button disabled={query.data?.nextCursor == null} onClick={() => { if (nextCursor != null) setCursors(v => [...v, nextCursor]) }}>다음</button></nav>
    </>}
    <p className="feature-footnote history-note">대회마다 시작 자금과 성과는 독립적이며 월별 수익률을 합산하지 않습니다.</p>
  </section>
}
