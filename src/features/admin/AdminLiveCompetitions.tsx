import { useState } from 'react'
import { adminAmount, adminTime } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { contestStatusLabel } from '../../lib/admin/fields'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { PageHeading } from './AdminUI'
import { PagedTable, StateBadge } from './AdminLiveUI'
import { AdminCompetitionProducts } from './AdminCompetitionProducts'
import { AdminMonthlyApproval } from './AdminMonthlyApproval'
import { isMonthlyDraft } from '../../lib/admin/monthly'
import type { Competition as Contest } from '../../lib/admin/products'
function ContestEditor({ contest, onClose }: { contest: Contest | null; onClose: () => void }) {
  const { propose } = useAdminCommands()
  const [month, setMonth] = useState(''), [capital, setCapital] = useState(''), [name, setName] = useState(contest?.name ?? '')
  return <FeatureDialog title={contest ? '대회 이름 변경' : '월간 대회 초안'} onClose={onClose}><form className="admin-dialog-body admin-form" onSubmit={e => { e.preventDefault(); propose({ title: contest ? '대회 이름 변경' : '월간 대회 초안 생성', path: '/admin/competitions/commands', body: { action: contest ? 'rename' : 'create-monthly', competitionId: contest?.id ?? null, expectedVersion: contest?.version ?? null, data: contest ? { name: name.trim() } : { month, initialCapital: capital } }, warning: contest && isMonthlyDraft(contest) ? '대회 이름은 승인 전에만 바꿀 수 있습니다.' : undefined }); onClose() }}>
    {contest ? <label>대회 이름<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label> : <><label>대회 월<input type="month" required value={month} onChange={e => setMonth(e.target.value)} /></label><label>원화 시작금<input required inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" value={capital} onChange={e => setCapital(e.target.value)} /></label><p className="admin-note">초안을 만든 뒤 월간 대회 승인에서 종목을 등록하고 승인하세요.</p></>}
    <div className="admin-form-actions justify-end"><button type="button" className="admin-button justify-center whitespace-nowrap" onClick={onClose}>취소</button><button type="submit" className="admin-button primary justify-center whitespace-nowrap">변경 내용 확인</button></div>
  </form></FeatureDialog>
}
export function AdminLiveCompetitions() {
  const { propose, locked } = useAdminCommands()
  const [editor, setEditor] = useState<{ contest: Contest | null } | null>(null)
  const [publish, setPublish] = useState<Contest | null>(null), [deadline, setDeadline] = useState('')
  const [selected, setSelected] = useState<{ id: string; view: 'products' | 'approval' } | null>(null)
  function action(c: Contest, action: string, title: string, warning?: string) { propose({ title, target: c.name, warning, path: '/admin/competitions/commands', body: { action, competitionId: c.id, expectedVersion: c.version, data: {} } }) }
  return <><PageHeading title="월간 대회"><button className="admin-button primary justify-center whitespace-nowrap" disabled={locked} onClick={() => setEditor({ contest: null })}>초안 생성</button></PageHeading>
    <PagedTable<Contest> path="/competitions" rowKey={r => r.id} label="월간 대회 목록" columns={[{ label: '대회', render: r => <span><strong>{r.name}</strong><small>{r.id}</small></span> }, { label: '기간 (KST)', render: r => <span>{adminTime(r.startsAt)}<small>~ {adminTime(r.endsAt)}</small></span> }, { label: '시작금 (KRW)', numeric: true, render: r => adminAmount(r.initialCapital) }, { label: '상태', render: r => <StateBadge value={r.status} label={contestStatusLabel(r.status)} /> }, { label: '관리', render: r => <div className="flex flex-wrap gap-3"><button className="admin-text-button whitespace-nowrap" onClick={() => setSelected({ id: r.id, view: 'products' })}>거래 상품</button>{r.status === 'draft' && <><button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => setEditor({ contest: r })}>이름 변경</button>{isMonthlyDraft(r) ? <button className="admin-text-button whitespace-nowrap" onClick={() => setSelected({ id: r.id, view: 'approval' })}>월간 대회 승인</button> : <button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => { setPublish(r); setDeadline(r.endsAt) }}>공개</button>}</>}{r.status === 'registration' && <button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => action(r, 'start', '대회 시작')}>시작</button>}{['draft', 'registration'].includes(r.status) && <button className="admin-text-button danger whitespace-nowrap" disabled={locked} onClick={() => action(r, 'cancel', '대회 취소', '이 달 대회가 완전히 끝나고 되돌릴 수 없습니다.')}>취소</button>}{r.status === 'running' && <button className="admin-text-button danger whitespace-nowrap" disabled={locked} onClick={() => action(r, 'complete', '대회 종료 처리')}>종료 처리</button>}</div> }]} />
    {editor && <ContestEditor contest={editor.contest} onClose={() => setEditor(null)} />}
    {publish && <FeatureDialog title="대회 공개" onClose={() => setPublish(null)}><form className="admin-dialog-body admin-form" onSubmit={e => { e.preventDefault(); propose({ title: '대회 공개', path: '/admin/competitions/commands', body: { action: 'publish', competitionId: publish.id, expectedVersion: publish.version, data: { registrationClosesAt: deadline } } }); setPublish(null) }}><p><strong>{publish.name}</strong></p><p className="admin-helper">상품 규칙과 참가 조건을 확인한 뒤 공개하세요.</p><label>참가 마감 (시간대 포함 ISO 8601)<input required value={deadline} onChange={e => setDeadline(e.target.value)} placeholder="2026-12-01T00:00:00+09:00" /></label><button className="admin-button primary justify-center whitespace-nowrap" type="submit">공개 내용 확인</button></form></FeatureDialog>}
    {selected?.view === 'products' && <AdminCompetitionProducts key={selected.id} id={selected.id} />}
    {selected?.view === 'approval' && <AdminMonthlyApproval key={selected.id} id={selected.id} />}
  </>
}
