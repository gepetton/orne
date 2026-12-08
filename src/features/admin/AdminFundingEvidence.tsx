import { useState } from 'react'
import { adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { financeLabels, observationInput, textInput, uuidInput, type FundingBinding, type EvidencePage } from '../../lib/admin/finance'
import { DataTable, ReadState } from './AdminLiveUI'
export function AdminFundingEvidence({ binding }: { binding: FundingBinding }) {
  const { revision, locked, propose } = useAdminCommands()
  const [type, setType] = useState<'Regular' | 'Special'>('Regular'), [cursors, setCursors] = useState<string[]>([])
  const [values, setValues] = useState<Record<string, string>>({}), [batch, setBatch] = useState<Record<string, string>[]>([]), [error, setError] = useState('')
  const [regular, setRegular] = useState(''), [special, setSpecial] = useState(''), [presence, setPresence] = useState(''), [reference, setReference] = useState('')
  const root = `competitionId=${binding.competitionId}&productRuleId=${binding.ruleId}`
  const read = useAdminRead<EvidencePage>(`/funding-evidence?${root}&rateType=${type}&limit=20${cursors.length ? `&after=${cursors.at(-1)}` : ''}`, revision)
  const fields = ['sourceEventId', 'rate', ...(type === 'Regular' ? ['periodStart', 'periodEnd'] : ['settlementAt']), 'sourceAt', 'receivedAt']
  function add() {
    try {
      if (batch.length >= 1000) throw new Error('한 번에 최대 1,000개까지 등록할 수 있습니다.')
      const event = observationInput(values, type)
      if (batch.some(b => b.sourceEventId === event.sourceEventId)) throw new Error('원천 이벤트 ID가 중복됩니다.')
      setBatch(b => [...b, event]); setValues({}); setError('')
    } catch (e) { setError((e as Error).message) }
  }
  function seal() {
    try {
      if (!['present', 'absent'].includes(presence)) throw new Error('특별 펀딩의 존재 여부를 명시적으로 확인하세요.')
      const data = { productRuleId: binding.ruleId, ...binding.source, regularEvidenceId: uuidInput(regular, '일반 펀딩 증거 ID'), specialEvidenceId: presence === 'absent' ? null : uuidInput(special, '특별 펀딩 증거 ID'), confirmationReference: textInput(reference, '확인 근거') }
      propose({ title: '펀딩 증거 구성 확정', resultKind: 'seal', path: '/admin/funding-evidence/commands', body: { competitionId: binding.competitionId, action: 'seal', data } }); setError('')
    } catch (e) { setError((e as Error).message) }
  }
  const nextCursor = read.data?.nextCursor
  return <>
    <div className="admin-tabs" role="group" aria-label="펀딩 종류">{(['Regular', 'Special'] as const).map(t => <button key={t} disabled={locked || batch.length > 0} aria-pressed={type === t} onClick={() => { setType(t); setCursors([]); setValues({}); setError('') }}>{t === 'Regular' ? '일반 펀딩' : '특별 펀딩'}</button>)}</div>
    <ReadState read={read} />{read.data && <><DataTable items={read.data.items} rowKey={r => r.id} label="펀딩 증거 목록" columns={[
      { label: '증거 / 원천 이벤트', render: r => <span>{r.sourceEventId}<small>{r.id}</small></span> }, { label: '펀딩률', numeric: true, render: r => r.rate }, { label: '정산 시각 (KST)', render: r => adminTime(r.settlementAt) },
      { label: '구성 확정', render: r => <span>{r.inventoryDeclared ? '확정' : '미확정'}<small>{r.confirmationReference}</small></span> },
      { label: '선택', render: r => <button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => { if (type === 'Regular') setRegular(r.id); else { setSpecial(r.id); setPresence('present') } }}>확정 대상으로 선택</button> },
    ]} /><div className="admin-table-footer justify-between text-(--ad-muted)"><span>{cursors.length + 1}페이지</span><button className="admin-button justify-center whitespace-nowrap" disabled={!cursors.length} onClick={() => setCursors(c => c.slice(0, -1))}>이전 증거</button><button className="admin-button justify-center whitespace-nowrap" disabled={!read.data.nextCursor} onClick={() => { if (nextCursor != null) setCursors(c => [...c, nextCursor]) }}>다음 증거</button></div></>}
    <button className="admin-text-button whitespace-nowrap" onClick={read.retry}>증거 새로고침</button>
    <section className="admin-product-editor"><h3>{type === 'Regular' ? '일반' : '특별'} 펀딩 원자료 등록</h3><p className="admin-note">확정된 원천 요율과 시각을 입력하세요. 원자료 등록은 증거금 정산이 아닙니다. 시각은 시간대를 포함한 ISO 8601 형식입니다.</p>
      <form className="admin-form" onSubmit={e => { e.preventDefault(); add() }}><fieldset className="admin-product-fields flex min-w-0 flex-col gap-5" disabled={locked}><div className="grid grid-cols-2 gap-4">{fields.map(f => <label key={f}>{financeLabels[f]}<input required maxLength={f === 'sourceEventId' ? 200 : 50} value={values[f] ?? ''} inputMode={f === 'rate' ? 'decimal' : undefined} placeholder={f.endsWith('At') || f.startsWith('period') ? '2026-11-06T08:00:00+09:00' : undefined} onChange={e => setValues(v => ({ ...v, [f]: e.target.value }))} /></label>)}</div><button className="admin-button justify-center whitespace-nowrap" type="submit">관측값 목록에 추가</button></fieldset></form>
      {batch.length > 0 && <><ul className="admin-product-drafts flex flex-col gap-3">{batch.map((b, i) => <li key={b.sourceEventId}><span>{b.sourceEventId}<small>요율 {b.rate} / {b.periodEnd ?? b.settlementAt}</small></span><button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => setBatch(items => items.filter((_, n) => i !== n))}>제외</button></li>)}</ul><button className="admin-button primary justify-center whitespace-nowrap" disabled={locked} onClick={() => propose({ title: `펀딩 원자료 ${batch.length}개 등록`, resultKind: 'evidence', path: '/admin/funding-evidence/commands', body: { competitionId: binding.competitionId, action: type === 'Regular' ? 'import-regular' : 'import-special', data: { productRuleId: binding.ruleId, ...binding.source, observations: batch } } })}>원자료 등록 내용 확인</button><button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => setBatch([])}>목록 비우기</button></>}
    </section>
    <section className="admin-product-editor"><h3>펀딩 증거 구성 확정</h3><p className="admin-helper">같은 시각에 정산할 일반 펀딩과 특별 펀딩을 확정합니다. ‘특별 펀딩 없음’은 미확인이 아니라 부재를 확인했다는 선언입니다. 확정 후에는 변경할 수 없습니다.</p><form className="admin-form" onSubmit={e => { e.preventDefault(); seal() }}><fieldset disabled={locked} className="admin-product-fields flex min-w-0 flex-col gap-5"><div className="grid grid-cols-2 gap-4"><label>일반 펀딩 증거 ID<input required value={regular} onChange={e => setRegular(e.target.value)} /></label><label>특별 펀딩 존재 여부<select aria-label="특별 펀딩 존재 여부" required value={presence} onChange={e => setPresence(e.target.value)}><option value="">선택</option><option value="present">특별 펀딩 있음</option><option value="absent">특별 펀딩 없음 확인</option></select></label>{presence === 'present' && <label>특별 펀딩 증거 ID<input required value={special} onChange={e => setSpecial(e.target.value)} /></label>}<label>확인 근거<input required maxLength={200} value={reference} onChange={e => setReference(e.target.value)} /></label></div><button type="submit" className="admin-button primary justify-center whitespace-nowrap">증거 구성 확정 내용 확인</button></fieldset></form></section>
    {error && <p role="alert" className="admin-error">{error}</p>}
  </>
}
