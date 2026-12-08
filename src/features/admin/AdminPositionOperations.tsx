import { useState } from 'react'
import { MemberApiError } from '../../lib/account/api'
import { adminAmount, adminTime, adminValue, useAdminRead } from '../../lib/admin/api'
import { optionLabel } from '../../lib/admin/fields'
import { useAdminCommands } from '../../lib/admin/command-context'
import { instantInput, uuidInput } from '../../lib/admin/finance'
import { FinanceFacts } from './AdminFinanceResult'
import { DataTable, ReadState } from './AdminLiveUI'
type Settlement = { id: string; rateType: string; settlementAt: string; appliedDelta: string; balanceAfter: string; liquidationRequired: boolean }
type PositionPage = { competitionId: string; participantId: string; marginId: string; currency: string; items: Settlement[]; nextEventCursor: string | null }
function PositionOperations({ competitionId, marginId, mode }: { competitionId: string; marginId: string; mode: 'settlements' | 'liquidations' }) {
  const { revision, locked, propose } = useAdminCommands()
  const [cursors, setCursors] = useState<string[]>([]), [through, setThrough] = useState(''), [error, setError] = useState(''), [kind, setKind] = useState('funding')
  const params = `competitionId=${competitionId}&marginId=${marginId}`
  const read = useAdminRead<PositionPage>(`/funding-settlements?${params}&limit=20${cursors.length ? `&afterEventId=${cursors.at(-1)}` : ''}`, revision)
  const owner = read.data
  const liquidation = useAdminRead<Record<string, unknown>>(mode === 'liquidations' && owner ? `/liquidations?${params}&kind=${kind}` : null, revision)
  const missingReceipt = liquidation.error instanceof MemberApiError && liquidation.error.status === 404
  function settle() {
    try {
      const cutoff = instantInput(through, '정산 요청 종료 시각')
      if (Date.parse(cutoff) > Date.now()) throw new Error('정산 요청 종료 시각은 미래일 수 없습니다.')
      propose({ title: '포지션 펀딩 정산', resultKind: 'settlement', path: '/admin/funding-settlements/commands', body: { competitionId, action: 'settle', data: { marginId, through: cutoff } } }); setError('')
    } catch (e) { setError((e as Error).message) }
  }
  return <section className="admin-live-section"><ReadState read={read} />{owner && <>
    <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>참가자 ID</dt><dd>{owner.participantId}</dd></div><div><dt>정산 통화</dt><dd>{owner.currency}</dd></div><div><dt>격리 증거금 ID</dt><dd>{owner.marginId}</dd></div></dl>
    {mode === 'settlements' ? <><DataTable items={owner.items} rowKey={r => r.id} label="펀딩 정산 영수증" columns={[
      { label: '시각 / 종류', render: r => <span>{adminTime(r.settlementAt)}<small>{optionLabel(r.rateType)}</small></span> }, { label: `실제 증감 (${owner.currency})`, numeric: true, render: r => adminAmount(r.appliedDelta) }, { label: '정산 후 증거금', numeric: true, render: r => adminAmount(r.balanceAfter) }, { label: '청산 필요', render: r => adminValue(r.liquidationRequired) }, { label: '영수증', render: r => <details><summary>상세</summary><FinanceFacts value={r} /></details> },
    ]} /><div className="admin-table-footer justify-between text-(--ad-muted)"><span>{cursors.length + 1}페이지</span><button className="admin-button justify-center whitespace-nowrap" disabled={!cursors.length} onClick={() => setCursors(c => c.slice(0, -1))}>이전 정산</button><button className="admin-button justify-center whitespace-nowrap" disabled={!owner.nextEventCursor} onClick={() => { const next = owner.nextEventCursor; if (next) setCursors(c => [...c, next]) }}>다음 정산</button></div>
      <form className="admin-product-editor admin-form" onSubmit={e => { e.preventDefault(); settle() }}><h3>격리 증거금 펀딩 정산</h3><p className="admin-note">금액은 저장된 요율, 가격, 수량으로 서버에서 계산합니다. 청산 조건에 도달하면 뒤이은 수취 이벤트를 처리하기 전에 중지될 수 있습니다.</p><label>정산 요청 종료 시각<input required disabled={locked} placeholder="2026-11-06T08:00:00+09:00" value={through} onChange={e => setThrough(e.target.value)} /></label>{error && <p className="admin-error" role="alert">{error}</p>}<button disabled={locked} className="admin-button primary justify-center whitespace-nowrap" type="submit">펀딩 정산 내용 확인</button></form>
    </> : <section className="admin-product-editor admin-form"><h3>저장된 발동 근거로 청산</h3><label>청산 근거<select disabled={locked} value={kind} onChange={e => setKind(e.target.value)}><option value="funding">펀딩</option><option value="price">가격</option></select></label>
      {missingReceipt ? <p className="admin-note">선택한 대상과 청산 종류에 해당하는 영수증이 없습니다. 이 응답만으로 청산 가능 여부를 판단할 수 없습니다.</p> : <ReadState read={liquidation} />}
      {liquidation.data && <><h3>기존 청산 영수증</h3><FinanceFacts value={liquidation.data} /></>}
      <p className="admin-helper">이미 저장된 청산 발동 근거와 당시 가격으로만 처리합니다. 새로운 발동 근거를 만들거나 정상 포지션을 강제로 닫는 기능은 아닙니다.</p>
      <button className="admin-button primary justify-center whitespace-nowrap" disabled={locked || liquidation.loading || !missingReceipt || !!liquidation.data} onClick={() => propose({ title: `${kind === 'funding' ? '펀딩' : '가격'} 발동 포지션 청산`, resultKind: 'liquidation', path: '/admin/liquidations/commands', body: { competitionId, action: `close-${kind}`, data: { marginId } } })}>청산 요청 내용 확인</button>
      <button className="admin-text-button whitespace-nowrap" onClick={liquidation.retry}>청산 영수증 새로고침</button>
    </section>}
  </>}<button className="admin-text-button whitespace-nowrap" onClick={read.retry}>포지션 기록 새로고침</button></section>
}
export function AdminPositionOperations({ competitionId, mode }: { competitionId: string; mode: 'settlements' | 'liquidations' }) {
  const [input, setInput] = useState(''), [target, setTarget] = useState(''), [error, setError] = useState('')
  return <><form className="admin-toolbar admin-form" onSubmit={e => { e.preventDefault(); try { setTarget(uuidInput(input, '격리 증거금 ID')); setError('') } catch (e) { setError((e as Error).message) } }}><label>격리 증거금 ID<input required value={input} onChange={e => setInput(e.target.value)} placeholder="UUID 형식" /></label><button className="admin-button justify-center whitespace-nowrap" type="submit">대상 확인</button></form><p className="admin-helper">현재 관리 API는 단일 격리 증거금 ID로 조회합니다. 포지션 평가나 정산 기록에서 격리 증거금 ID를 복사해 입력하세요. 서버가 대회 소속과 참가자를 확인합니다.</p>{error && <p role="alert" className="admin-error">{error}</p>}{target && <PositionOperations key={`${target}:${mode}`} competitionId={competitionId} marginId={target} mode={mode} />}</>
}
