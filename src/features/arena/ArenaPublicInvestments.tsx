import { competitionPath, type Rank } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

type Investments = { visibility: 'public' | 'private'; names: string[] }
export function ArenaPublicInvestments({ competitionId, participant, onClose }: { competitionId: string; participant: Rank; onClose: () => void }) {
  const query = useArenaRead<Investments>(`${competitionPath(competitionId)}/participants/${encodeURIComponent(participant.participantId)}/investments`, false, 0, false, 15000)
  const data = query.data
  const name = participant.nickname || (participant.kind === 'bot' ? 'AI 참가자' : '참가자')
  return <FeatureDialog title={`${name} 보유 종목`} onClose={onClose}>
    <div className="feature-dialog-content">
      {query.loading ? null
        : query.error ? <p role="alert">보유 종목을 확인하지 못했어요. <button className="feature-text-link" onClick={query.reload}>다시 확인</button></p>
        : data?.visibility === 'private' ? <p>보유 종목을 공개하지 않은 참가자예요.</p>
        : data?.visibility === 'public' ? <>
          {data.names.length ? <ul aria-label="공개 보유 종목">{data.names.map((value, index) => <li key={`${index}:${value}`}>{value}</li>)}</ul> : <p>현재 공개된 보유 종목이 없어요.</p>}
          <button className="feature-text-link" onClick={query.reload}>다시 확인</button>
        </> : <p role="alert">공개 상태를 확인하지 못했어요. <button className="feature-text-link" onClick={query.reload}>다시 확인</button></p>}
      <p className="feature-footnote">참가자가 공개한 종목명만 표시합니다. 수량, 진입가, 매매 방향, 거래 내역은 공개하지 않습니다.</p>
    </div>
  </FeatureDialog>
}
