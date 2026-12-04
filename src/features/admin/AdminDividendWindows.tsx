import { useState } from 'react'
import { adminTime } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { instantInput, textInput, type FundingBinding } from '../../lib/admin/finance'
import { PagedTable } from './AdminLiveUI'
type Window = { id: string; source_event_id: string; revision: number; status: string; settlement_at: string | null; source_at: string; received_at: string }
export function AdminDividendWindows({ binding }: { binding: FundingBinding }) {
  const { locked, propose } = useAdminCommands()
  const [edit, setEdit] = useState<Window | null>(null), [event, setEvent] = useState(''), [at, setAt] = useState(''), [source, setSource] = useState(''), [received, setReceived] = useState(''), [status, setStatus] = useState('scheduled'), [error, setError] = useState('')
  function review() {
    try {
      const data: Record<string, string | number | null> = { sourceEventId: textInput(event, '원천 이벤트 ID'), settlementAt: edit && status === 'cancelled' ? null : instantInput(at, '정산 시각'), sourceAt: instantInput(source, '원천 시각'), receivedAt: instantInput(received, '수신 시각') }
      if (edit) { data.revision = edit.revision + 1; data.status = status }
      propose({ title: edit ? status === 'cancelled' ? '배당 일정 취소 기록' : '배당 일정 정정' : '배당 일정 등록', resultKind: 'dividend', path: '/admin/dividend-windows/commands', body: { competitionId: binding.competitionId, productRuleId: binding.ruleId, ...binding.source, action: edit ? 'revise' : 'announce', data } }); setError('')
    } catch (e) { setError((e as Error).message) }
  }
  return <><PagedTable<Window> path={`/dividend-windows?competitionId=${binding.competitionId}&productRuleId=${binding.ruleId}`} label="배당 일정" rowKey={r => r.id} columns={[
    { label: '원천 이벤트', render: r => r.source_event_id }, { label: '정산 시각 (KST)', render: r => adminTime(r.settlement_at) }, { label: '상태', render: r => r.status === 'cancelled' ? '취소' : '예정' }, { label: '정정 순번', numeric: true, render: r => r.revision }, { label: '기록', render: r => <button disabled={locked} className="admin-text-button whitespace-nowrap" onClick={() => { setEdit(r); setEvent(r.source_event_id); setAt(r.settlement_at ?? ''); setStatus(r.status); setSource(''); setReceived(''); setError('') }}>정정 또는 취소</button> },
  ]} /><section className="admin-product-editor"><h3>{edit ? `배당 일정 정정 (다음 순번 ${edit.revision + 1})` : '배당 일정 공지'}</h3><p className="admin-note">일정 기록만 추가하며 배당 금액을 지급하지 않습니다. 정정은 새 이력으로 저장하고 과거 체결과 정산은 변경하지 않습니다.</p>
    <form className="admin-form" onSubmit={e => { e.preventDefault(); review() }}><fieldset disabled={locked} className="admin-product-fields flex min-w-0 flex-col gap-5"><div className="grid grid-cols-2 gap-4"><label>원천 이벤트 ID<input required readOnly={!!edit} maxLength={200} value={event} onChange={e => setEvent(e.target.value)} /></label>{edit && <label>공지 상태<select value={status} onChange={e => setStatus(e.target.value)}><option value="scheduled">예정 시각 정정</option><option value="cancelled">취소 공지</option></select></label>}{(!edit || status !== 'cancelled') && <label>정산 시각<input required placeholder="2026-11-06T08:00:00+09:00" value={at} onChange={e => setAt(e.target.value)} /></label>}<label>원천 시각<input required value={source} onChange={e => setSource(e.target.value)} /></label><label>수신 시각<input required value={received} onChange={e => setReceived(e.target.value)} /></label></div><div className="admin-form-actions justify-end">{edit && <button type="button" className="admin-button justify-center whitespace-nowrap" onClick={() => { setEdit(null); setEvent(''); setAt(''); setSource(''); setReceived(''); setError('') }}>새 공지 작성</button>}<button type="submit" className="admin-button primary justify-center whitespace-nowrap">일정 기록 내용 확인</button></div></fieldset></form>{error && <p className="admin-error" role="alert">{error}</p>}
  </section></>
}
