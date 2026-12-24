import { arenaDate, arenaNumber, arenaPercent, competitionPath, type Board, type Participation } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { haltedRankNote, haltedSettlementNote } from '../../lib/trading/halt'

/** On-demand owner-only valuation; never infer performance from public rank or cash alone. */
export function ArenaPerformanceDialog({ competition, onClose }: { competition: Pick<Participation, 'id' | 'name' | 'timeZone'>; onClose: () => void }) {
  const query = useArenaRead<Board>(`/me${competitionPath(competition.id)}/leaderboard?limit=1`, true)
  const board = query.data, mine = board?.mine
  const metrics = [
    { label: '전체 순위', value: mine?.rank != null ? `${mine.rank}위` : '평가 대기' },
    { label: '원화 평가금액', value: `${arenaNumber(mine?.equityKrw, 0)} KRW`, exact: mine?.equityKrw },
    { label: '총손익', value: `${arenaNumber(mine?.totalPnl, 0)} KRW`, exact: mine?.totalPnl },
    { label: '수익률', value: arenaPercent(mine?.returnPercent ?? null), exact: mine?.returnPercent },
  ]
  return <FeatureDialog title={`${competition.name} · 내 성과`} onClose={onClose}>
    <div className="feature-dialog-content">
      {query.loading ? null : query.error ? <p role="alert">{query.error} <button className="feature-text-link" onClick={query.reload}>다시 확인</button></p> : !mine ? <p>아직 평가할 참가 기록이 없어요.</p> : <>
        <p>{board?.provisional ? '잠정 평가' : '최종 결과'} · {arenaDate(board?.evaluatedAt ?? null, competition.timeZone)} 기준</p>
        <dl className="arena-performance-metrics grid grid-cols-2 gap-x-6 gap-y-5" aria-label="내 대회 성과">{metrics.map(metric => <div key={metric.label}><dt className="text-xs text-muted">{metric.label}</dt><dd className="mt-1 text-lg font-semibold break-words tabular-nums" title={metric.exact ?? undefined}>{metric.value}</dd></div>)}</dl>
        {board?.status === 'pending_settlement' ? <p role="status">{board.pendingReason === 'MARKET_HALTED' ? haltedSettlementNote : '종료 정산 중이에요. 확정 전에는 순위와 성과를 표시하지 않습니다.'}</p> : mine.valuationStatus !== 'available' ? <p role="status">평가에 필요한 데이터를 확인 중이에요. 확인되지 않은 값은 표시하지 않습니다.</p> : mine.rank == null && <p role="status">다른 참가자의 평가가 완료되면 전체 순위를 확인할 수 있어요.</p>}
        {board?.haltedQuoteAt && board.status !== 'pending_settlement' && <p>{haltedRankNote}</p>}
        <p>대회 평가 대상 {board?.eligibleCount ?? '—'}명 · 평가 완료 {board?.evaluatedCount ?? '—'}명</p>
        <button className="feature-button whitespace-nowrap" onClick={query.reload}>성과 새로고침</button>
      </>}
    </div>
  </FeatureDialog>
}
