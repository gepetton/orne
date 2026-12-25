import { useRef, useState, type ReactNode } from 'react'
import { memberApi, MemberApiError } from '../../lib/account/api'
import { adminError, adminValue } from '../../lib/admin/api'
import { AdminCommands, type CommandDraft } from '../../lib/admin/command-context'
import { monthlyCommandApplied } from '../../lib/admin/monthly'
import { productLabels } from '../../lib/admin/products'
import { fieldLabel, fieldValue } from '../../lib/admin/fields'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToast } from '../../shared/ui/Toast'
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
  const [busy, setBusy] = useState(false), [definite, setDefinite] = useState(false), [revision, setRevision] = useState(0)
  // A status read showed the pending command never reached the server, so sending the same command again is safe.
  const [missing, setMissing] = useState(false)
  const submitting = useRef(false)
  const [showToast, hideToast] = useToast()
  const current = pending ?? draft
  async function execute() {
    if (!current || submitting.current || (!pending && !reason.trim())) return
    const command: Pending = pending ?? { ...current, body: { ...current.body, commandId: crypto.randomUUID(), reason: reason.trim() } }
    submitting.current = true; setBusy(true); setError(''); setDefinite(false)
    const finish = () => {
      sessionStorage.removeItem(storageKey)
      setPending(null); setDraft(null); setReason(''); setMissing(false); setRevision(v => v + 1)
      showToast(`${command.title}: 서버 처리 결과를 확인했습니다.`, 'info')
    }
    if (pending && !missing) {
      try {
        const applied = await monthlyCommandApplied(command.body)
        if (applied !== null) {
          if (applied) finish()
          else setMissing(true)
          submitting.current = false; setBusy(false)
          return
        }
      } catch (e) {
        // A failed status read says nothing about the command, so it stays pending.
        setError(adminError(e)); submitting.current = false; setBusy(false)
        return
      }
    }
    setMissing(false)
    try {
      // Store before sending. An uncertain response must reuse exactly this command, including its version and reason.
      sessionStorage.setItem(storageKey, JSON.stringify(command)); setPending(command)
      await memberApi(command.path, { method: 'POST', body: command.body })
      finish()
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
  return <AdminCommands value={{ revision, locked: !!current, propose: next => { if (!current) { setDraft(next); setReason(''); setError(''); setDefinite(false); hideToast() } } }}>
    {children}
    {current && <FeatureDialog title={current.title} onClose={close} dismissible={!busy && (!pending || definite)}><form className="admin-dialog-body admin-form" onSubmit={e => { e.preventDefault(); void execute() }}>
      <p>서버에 적용할 내용을 확인하세요. 처리 사유와 변경 이력이 기록됩니다.</p>
      {current.warning && <p className="admin-warning" role="note"><strong>위험 작업</strong> {current.warning}</p>}
      <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>대상</dt><dd>{current.target && <strong className="block">{current.target}</strong>}{adminValue(current.body.id ?? current.body.competitionId ?? current.body.provider ?? current.body.alertId ?? (current.body.data as Record<string, unknown> | undefined)?.sourceRuleId ?? (current.labels ? Object.values((current.body.data ?? {}) as Record<string, unknown>)[0] : undefined) ?? (current.path === '/admin/maintenance/commands' ? '오르네 웹사이트' : current.path === '/admin/site-features/commands' ? '오르네 웹사이트 영역' : undefined))}</dd></div><div><dt>작업</dt><dd>{current.title}</dd></div>{current.body.expectedVersion !== undefined && <div><dt>확인한 버전</dt><dd>{adminValue(current.body.expectedVersion)}</dd></div>}</dl>
      {changes.length > 0 && <dl className="admin-review-fields flex flex-col gap-3">{changes.map(([key, value]) => <div key={key} className={key === 'products' ? 'admin-product-review-row' : undefined}><dt>{key === 'products' ? '등록 상품' : current.labels?.[key] ?? fieldLabel(key)}</dt><dd>{current.before && adminValue(current.before[key]) !== adminValue(value) && <del>{adminValue(fieldValue(key, current.before[key]))}</del>}{key === 'products' && Array.isArray(value) ? <ol className="admin-product-review">{value.map((product: Record<string, unknown>, i: number) => <li key={i}><strong>{i + 1}. {adminValue(product.code)}</strong><dl>{Object.entries(product).map(([field, entry]) => <div key={field}><dt>{productLabels[field] ?? field}</dt><dd>{adminValue(fieldValue(field, entry))}</dd></div>)}</dl></li>)}</ol> : <span>{value && typeof value === 'object' ? JSON.stringify(value, null, 2) : adminValue(fieldValue(key, value))}</span>}</dd></div>)}</dl>}
      <label>처리 사유<input required maxLength={240} value={pending?.body.reason ?? reason} disabled={!!pending || busy} onChange={e => setReason(e.target.value)} /></label>
      {pending && !definite && <p className="admin-note">{missing ? '서버에 아직 반영되지 않았습니다. 같은 요청 번호와 내용으로 다시 보낼 수 있습니다.' : '기존 요청의 결과를 확인합니다. 새 요청을 만들지 않고 동일한 요청 번호와 내용으로 재시도합니다.'}</p>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-form-actions justify-end">{(!pending || definite) && <button type="button" disabled={busy} className="admin-button justify-center whitespace-nowrap" onClick={close}>{definite ? '닫고 최신 내용 확인' : '취소'}</button>}<button type="submit" disabled={busy || definite || (!pending && !reason.trim())} className="admin-button primary justify-center whitespace-nowrap">{busy ? '처리 확인 중…' : missing ? '같은 요청 다시 보내기' : pending ? '같은 요청으로 결과 확인' : '확인하고 적용'}</button></div>
    </form></FeatureDialog>}
  </AdminCommands>
}
