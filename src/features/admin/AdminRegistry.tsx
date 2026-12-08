import { useState } from 'react'
import { adminTime, adminValue, type RegistryRecord } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { type RegistryEntity, entityNames, fieldLabel, fieldValue, optionLabel, registryFields, stateLabels } from '../../lib/admin/fields'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { PageHeading } from './AdminUI'
import { PagedTable, StateBadge } from './AdminLiveUI'
function RecordEditor({ entity, record, onClose }: { entity: RegistryEntity; record: RegistryRecord | null; onClose: () => void }) {
  const { propose } = useAdminCommands()
  const fields = registryFields[entity]
  const [id, setId] = useState(record?.id ?? (entity === 'bot' ? crypto.randomUUID() : ''))
  const [draft, setDraft] = useState<Record<string, string | boolean>>(() => Object.fromEntries(fields.map(field => [field.key, record?.data[field.key] == null ? field.initial ?? field.options?.[0] ?? (field.type === 'boolean' ? false : '') : field.type === 'boolean' ? !!record.data[field.key] : String(record.data[field.key])])))
  const [error, setError] = useState('')
  function review() {
    try {
      if (!/^[A-Za-z0-9][A-Za-z0-9:_./-]{0,199}$/.test(id.trim())) throw new Error('ID에는 영문, 숫자와 : _ . / - 만 사용할 수 있습니다.')
      const data = Object.fromEntries(fields.map(field => {
        const value = draft[field.key]
        if (value === undefined) throw new Error(`${field.label}을(를) 입력하세요.`)
        if (field.type === 'boolean') return [field.key, value]
        const text = String(value).trim()
        if (!text && field.nullable) return [field.key, null]
        if (!text) throw new Error(`${field.label}을(를) 입력하세요.`)
        if (field.type === 'integer') {
          if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) throw new Error(`${field.label}은(는) 정수로 입력하세요.`)
          return [field.key, Number(text)]
        }
        if (field.type === 'decimal' && !/^\d+(\.\d+)?$/.test(text)) throw new Error(`${field.label}은(는) 소수로 입력하세요.`)
        return [field.key, text]
      }))
      propose({ title: `${entityNames[entity]} ${record ? '수정' : '등록'}`, path: `/admin/registries/${entity}/commands`, before: record?.data, body: { action: record ? 'update' : 'create', id: id.trim(), expectedVersion: record?.version ?? null, data } }); onClose()
    } catch (e) { setError(e instanceof Error ? e.message : '입력 내용을 확인하세요.') }
  }
  return <FeatureDialog title={`${entityNames[entity]} ${record ? '수정' : '등록'}`} onClose={onClose}><form className="admin-dialog-body admin-form" onSubmit={e => { e.preventDefault(); review() }}>
    <label>ID<input required maxLength={200} value={id} readOnly={!!record} onChange={e => setId(e.target.value)} /></label>
    {record && <p className="admin-helper">버전 {record.version}</p>}
    {entity === 'instrument' && <p className="admin-note">계약 단위 검증을 완료하려면 근거 URL과 확인일이 필요합니다. 보통주 환산 근거를 확인한 경우에만 환산 배수를 입력하세요. 거래를 활성화하려고 임의로 1을 입력하지 마세요.</p>}
    <div className="grid grid-cols-2 gap-4">{fields.map(field => <label key={field.key} className={field.type === 'boolean' ? 'admin-checkbox' : undefined}>{field.type !== 'boolean' && <>{field.label}{field.nullable ? ' (선택)' : ''}</>}
      {field.type === 'boolean' ? <><input type="checkbox" checked={!!draft[field.key]} onChange={e => setDraft(v => ({ ...v, [field.key]: e.target.checked }))} />{field.label}</> : field.options ? <select value={String(draft[field.key])} onChange={e => setDraft(v => ({ ...v, [field.key]: e.target.value }))}>{field.options.map(value => <option key={value} value={value}>{optionLabel(value)}</option>)}</select> : field.type === 'long' ? <textarea required={!field.nullable} maxLength={field.key === 'conditions' ? 8000 : 4000} value={String(draft[field.key])} onChange={e => setDraft(v => ({ ...v, [field.key]: e.target.value }))} /> : <input required={!field.nullable} type={field.type === 'date' ? 'date' : field.type === 'url' ? 'url' : 'text'} inputMode={field.type === 'integer' ? 'numeric' : field.type === 'decimal' ? 'decimal' : undefined} maxLength={field.type === 'url' ? 2000 : 200} value={String(draft[field.key])} onChange={e => setDraft(v => ({ ...v, [field.key]: e.target.value }))} />}
    </label>)}</div>
    {entity === 'policy' && <p className="admin-note">권한은 용도별로 검토하세요. 운영자의 공개 결정과 제공처 이용 허가 근거를 구분해 기록합니다.</p>}
    {entity === 'member' && <p className="admin-note">정지는 계정 접근과 세션에 영향을 줍니다. 거래 기록은 보존됩니다.</p>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    <div className="admin-form-actions justify-end"><button type="button" className="admin-button justify-center whitespace-nowrap" onClick={onClose}>취소</button><button className="admin-button primary justify-center whitespace-nowrap" type="submit">변경 내용 확인</button></div>
  </form></FeatureDialog>
}
function RegistryList({ entity }: { entity: RegistryEntity }) {
  const { locked, propose } = useAdminCommands()
  const [input, setInput] = useState(''), [query, setQuery] = useState(''), [state, setState] = useState('')
  const [editor, setEditor] = useState<{ record: RegistryRecord | null } | null>(null)
  const states = entity === 'policy' ? ['allowed', 'conditional', 'unknown', 'disallowed'] : entity === 'member' ? ['active', 'suspended', 'withdrawn'] : ['active', 'disabled']
  const path = `/registries/${entity}?query=${encodeURIComponent(query)}${state ? `&state=${state}` : ''}`
  const status = (r: RegistryRecord) => entity === 'policy' ? String(r.data.fetch_permission) : String(r.data.status ?? (r.data.enabled ? 'active' : 'disabled'))
  return <><form className="admin-toolbar" onSubmit={e => { e.preventDefault(); setQuery(input.trim()) }}><label className="admin-search h-[38px] w-[340px] items-center text-(--ad-muted) [background:var(--ad-surface)]"><span className="sr-only">이름 또는 ID 검색</span><input type="search" maxLength={80} placeholder="이름 또는 ID 검색" value={input} onChange={e => setInput(e.target.value)} /></label><button className="admin-button justify-center whitespace-nowrap" type="submit">검색</button><label className="admin-filter"><span className="sr-only">상태 필터</span><select value={state} onChange={e => setState(e.target.value)}><option value="">모든 상태</option>{states.map(s => <option key={s} value={s}>{stateLabels[s]}</option>)}</select></label>{entity !== 'member' && <button type="button" className="admin-button primary justify-center whitespace-nowrap" disabled={locked} onClick={() => setEditor({ record: null })}>{entityNames[entity]} 등록</button>}</form>
    <PagedTable<RegistryRecord> key={path} path={path} label={`${entityNames[entity]} 목록`} rowKey={r => r.id} columns={[
      { label: '이름 / ID', render: r => <span><strong>{adminValue(r.data.name_ko ?? r.data.nickname ?? r.data.display_name ?? r.data.name ?? r.data.symbol ?? r.data.upstream_symbol ?? r.id)}</strong><small>{r.id}</small></span> },
      { label: entity === 'member' ? '가입일' : '원천 / 분류', render: r => entity === 'member' ? adminTime(String(r.data.created_at)) : adminValue(r.data.provider ?? fieldValue('category', r.data.category ?? r.data.kind)) },
      { label: '상태', render: r => <StateBadge value={status(r)} label={stateLabels[status(r)] ?? status(r)} /> }, { label: '버전', render: r => r.version },
      { label: '관리', render: r => <div className="flex flex-wrap gap-3"><button className="admin-text-button whitespace-nowrap" disabled={locked || r.data.status === 'withdrawn'} onClick={() => setEditor({ record: r })}>수정</button>{entity !== 'member' && <button className={`admin-text-button whitespace-nowrap${entity === 'policy' || status(r) === 'active' ? ' danger' : ''}`} disabled={locked} onClick={() => propose({ title: `${entityNames[entity]} ${entity === 'policy' || status(r) === 'active' ? '비활성화' : '활성화'}`, path: `/admin/registries/${entity}/commands`, body: { id: r.id, expectedVersion: r.version, action: entity === 'policy' || status(r) === 'active' ? 'disable' : 'enable', data: null } })}>{entity === 'policy' ? '전체 권한 차단' : status(r) === 'active' ? '비활성화' : '활성화'}</button>}<details><summary>저장 내용</summary><dl className="admin-stored-fields">{Object.entries(r.data).map(([key, value]) => <div key={key}><dt title={key}>{fieldLabel(key)}</dt><dd>{adminValue(fieldValue(key, value))}</dd></div>)}</dl></details></div> },
    ]} />{editor && <RecordEditor entity={entity} record={editor.record} onClose={() => setEditor(null)} />}</>
}
export function AdminRegistry({ entities, title, description }: { entities: [RegistryEntity, ...RegistryEntity[]]; title: string; description?: string }) {
  const [entity, setEntity] = useState(entities[0])
  return <><PageHeading title={title} description={description} />{entities.length > 1 && <div className="admin-tabs" role="group" aria-label="등록부 종류">{entities.map(e => <button key={e} aria-pressed={entity === e} onClick={() => setEntity(e)}>{entityNames[e]}</button>)}</div>}<RegistryList key={entity} entity={entity} /></>
}
