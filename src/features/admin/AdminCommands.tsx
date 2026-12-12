import { useRef, useState, type ReactNode } from 'react'
import { memberApi, MemberApiError } from '../../lib/account/api'
import { adminError, adminValue } from '../../lib/admin/api'
import { AdminCommands, type CommandDraft } from '../../lib/admin/command-context'
import { productLabels } from '../../lib/admin/products'
import { fieldLabel, fieldValue } from '../../lib/admin/fields'
import { financeLabels, type FinanceResultKind } from '../../lib/admin/finance'
import { AdminFinanceResult } from './AdminFinanceResult'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
type Pending = CommandDraft & { body: Record<string, unknown> & { commandId: string; reason: string } }
export function AdminCommandProvider({ memberId, children }: { memberId: string; children: ReactNode }) {
  const storageKey = `orne:admin:pending:${memberId}`
  const [pending, setPending] = useState<Pending | null>(() => {
    try {
      const raw = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Pending | null
      return raw && typeof raw.path === 'string' && raw.path.startsWith('/admin/') && typeof raw.body?.commandId === 'string' && typeof raw.body.reason === 'string' ? raw : null
    } catch { return null }
  })
  const [draft, setDraft] = useState<CommandDraft | null>(null), [reason, setReason] = useState(''), [error, setError] = useState('')
  const [busy, setBusy] = useState(false), [definite, setDefinite] = useState(false), [revision, setRevision] = useState(0), [notice, setNotice] = useState('')
  const [receipt, setReceipt] = useState<{ title: string; kind: FinanceResultKind; data: unknown } | null>(null)
  const submitting = useRef(false)
  const current = pending ?? draft
  async function execute() {
    if (!current || submitting.current || (!pending && !reason.trim())) return
    const command: Pending = pending ?? { ...current, body: { ...current.body, commandId: crypto.randomUUID(), reason: reason.trim() } }
    submitting.current = true; setBusy(true); setError(''); setDefinite(false)
    try {
      // Store before sending. An uncertain response must reuse exactly this command, including its version and reason.
      sessionStorage.setItem(storageKey, JSON.stringify(command)); setPending(command)
      const response = await memberApi(command.path, { method: 'POST', body: command.body })
      sessionStorage.removeItem(storageKey)
      setPending(null); setDraft(null); setReason(''); setRevision(v => v + 1)
      if (command.resultKind) setReceipt({ title: command.title, kind: command.resultKind, data: response })
      else setNotice(`${command.title}: 서버 처리 결과를 확인했습니다.`)
    } catch (e) {
      setError(adminError(e))
      setDefinite(e instanceof MemberApiError && [400, 403, 404, 409, 422].includes(e.status))
    } finally { submitting.current = false; setBusy(false) }
  }
  function close() {
    if (busy || (pending && !definite)) return
    if (pending) { sessionStorage.removeItem(storageKey); setPending(null); setRevision(v => v + 1) }
    setDraft(null); setError(''); setReason('')
  }
  const changes = current?.body.data && typeof current.body.data === 'object' ? Object.entries(current.body.data as Record<string, unknown>) : []
  return <AdminCommands value={{ revision, locked: !!current || !!receipt, propose: next => { if (!current && !receipt) { setDraft(next); setReason(''); setError(''); setDefinite(false); setNotice('') } } }}>
    {children}
    {receipt && <FeatureDialog title={`${receipt.title} 결과`} onClose={() => setReceipt(null)}><AdminFinanceResult kind={receipt.kind} result={receipt.data} /></FeatureDialog>}
    {notice && <div className="admin-toast fixed right-8 bottom-7 z-[60] max-w-[560px] text-(--orne-paper) [box-shadow:0_4px_20px_color-mix(in_srgb,var(--orne-accent-97)_12.5490196078%,transparent)] [background:var(--orne-text-85)]" role="status"><span>{notice}</span><button aria-label="알림 닫기" onClick={() => setNotice('')}>×</button></div>}
    {current && <FeatureDialog title={current.title} onClose={close} dismissible={!busy && (!pending || definite)}><form className="admin-dialog-body admin-form" onSubmit={e => { e.preventDefault(); void execute() }}>
      <p>서버에 적용할 내용을 확인하세요. 처리 사유와 변경 이력이 기록됩니다.</p>
      {current.warning && <p className="admin-warning" role="note"><strong>위험 작업</strong> {current.warning}</p>}
      <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>대상</dt><dd>{adminValue(current.body.id ?? current.body.competitionId ?? current.body.provider ?? current.body.alertId ?? (current.body.data as Record<string, unknown> | undefined)?.sourceRuleId ?? (current.path === '/admin/maintenance/commands' ? '오르네 웹사이트' : current.path === '/admin/site-features/commands' ? '오르네 웹사이트 영역' : undefined))}</dd></div><div><dt>작업</dt><dd>{current.title}</dd></div>{current.body.expectedVersion !== undefined && <div><dt>확인한 버전</dt><dd>{adminValue(current.body.expectedVersion)}</dd></div>}</dl>
      {['productRuleId', 'policyId', 'sourceKey', 'origin'].some(k => current.body[k] !== undefined) && <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4">{['productRuleId', 'policyId', 'sourceKey', 'origin'].filter(k => current.body[k] !== undefined).map(k => <div key={k}><dt>{financeLabels[k]}</dt><dd>{adminValue(current.body[k])}</dd></div>)}</dl>}
      {changes.length > 0 && <dl className="admin-review-fields flex flex-col gap-3">{changes.map(([key, value]) => <div key={key} className={['products', 'observations'].includes(key) ? 'admin-product-review-row' : undefined}><dt>{key === 'products' ? '등록 상품' : financeLabels[key] ?? fieldLabel(key)}</dt><dd>{current.before && adminValue(current.before[key]) !== adminValue(value) && <del>{adminValue(fieldValue(key, current.before[key]))}</del>}{['products', 'observations'].includes(key) && Array.isArray(value) ? <ol className="admin-product-review">{value.map((product: Record<string, unknown>, i: number) => <li key={i}><strong>{i + 1}. {adminValue(product.code ?? product.sourceEventId)}</strong><dl>{Object.entries(product).map(([field, entry]) => <div key={field}><dt>{productLabels[field] ?? financeLabels[field] ?? field}</dt><dd>{adminValue(fieldValue(field === 'fundingOrigin' ? 'origin' : field, entry))}</dd></div>)}</dl></li>)}</ol> : <span>{value === null && key === 'specialEvidenceId' ? '특별 펀딩 없음으로 확정' : value && typeof value === 'object' ? JSON.stringify(value, null, 2) : adminValue(fieldValue(key, value))}</span>}</dd></div>)}</dl>}
      <label>처리 사유<input required maxLength={240} value={pending?.body.reason ?? reason} disabled={!!pending || busy} onChange={e => setReason(e.target.value)} /></label>
      {pending && !definite && <p className="admin-note">기존 요청의 결과를 확인합니다. 새 요청을 만들지 않고 동일한 요청 번호와 내용으로 재시도합니다.</p>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-form-actions justify-end">{(!pending || definite) && <button type="button" disabled={busy} className="admin-button justify-center whitespace-nowrap" onClick={close}>{definite ? '닫고 최신 내용 확인' : '취소'}</button>}<button type="submit" disabled={busy || definite || (!pending && !reason.trim())} className="admin-button primary justify-center whitespace-nowrap">{busy ? '처리 확인 중…' : pending ? '같은 요청으로 결과 확인' : '확인하고 적용'}</button></div>
    </form></FeatureDialog>}
  </AdminCommands>
}
