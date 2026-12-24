import { useState, type ReactNode } from 'react'
import { memberApi } from '../../lib/account/api'
import { adminAmount, adminCodeMessage, adminError, adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { contestStatusLabel } from '../../lib/admin/fields'
import { kstInstant, lineupProblems, monthlyLineupPath, previewProblems, type MonthlyLineup, type MonthlyPreview } from '../../lib/admin/monthly'
import type { Competition } from '../../lib/admin/products'
import { DataTable, ReadState, StateBadge } from './AdminLiveUI'

const commandsPath = '/admin/competitions/commands'
type StepState = 'done' | 'current' | 'waiting'
const stepLabels: Record<StepState, [string, string]> = { done: ['active', '완료'], current: ['pending', '진행할 단계'], waiting: ['waiting', '대기'] }
function Step({ number, title, state, children }: { number: number; title: string; state: StepState; children?: ReactNode }) {
  const [tone, label] = stepLabels[state]
  return <li className="flex flex-col gap-3" aria-label={title} aria-current={state === 'current' ? 'step' : undefined}>
    <h3 className="flex items-center gap-2 text-sm font-semibold">{number}. {title}<StateBadge value={tone} label={label} /></h3>
    {children}
  </li>
}
function Problems({ title, items }: { title: string; items: string[] }) {
  return <div className="admin-warning" role="alert"><strong>{title}</strong><ul className="mt-1 list-disc pl-4">{items.map(item => <li key={item}>{item}</li>)}</ul></div>
}
function LineupStep({ contest, lineup, onRefresh }: { contest: Competition; lineup: MonthlyLineup; onRefresh: () => void }) {
  const { locked, propose } = useAdminCommands()
  const blocked = lineup.items.filter(item => item.blockedBy)
  const problems = lineupProblems(lineup)
  const table = <DataTable items={lineup.items} label="월간 대회 고정 종목" rowKey={item => item.code} columns={[
    { label: '종목', render: item => <span>{item.name ?? '이름 없음'}<small>{item.assetId}</small></span> },
    { label: '통화', render: item => item.currency },
    { label: '수량 단위', numeric: true, render: item => item.quantityStep },
    { label: '상태', render: item => item.registered ? '등록됨' : item.blockedBy ? <span className="admin-attention-text">{adminCodeMessage(item.blockedBy)}</span> : '등록 가능' },
  ]} />
  return <>
    {lineup.registered ? <details><summary>등록한 {lineup.items.length}개 종목 보기</summary>{table}</details> : table}
    {problems.length > 0 && <Problems title="등록할 수 없습니다" items={problems} />}
    {!lineup.registered && <>
      {blocked.length > 0 && <Problems title="지금은 등록할 수 없습니다" items={[`${blocked.length}개 종목이 준비되지 않았습니다. 표의 상태를 확인하고 목록을 다시 불러오세요.`]} />}
      <p className="admin-note">{lineup.items.length}개 종목과 종료 평가 방식을 한 번에 등록합니다. 하나라도 거절되면 아무것도 등록되지 않습니다.</p>
      <div className="admin-form-actions justify-end">
        <button type="button" className="admin-button justify-center whitespace-nowrap" onClick={onRefresh}>목록 다시 불러오기</button>
        <button type="button" className="admin-button primary justify-center whitespace-nowrap" disabled={locked || contest.status !== 'draft' || problems.length > 0 || blocked.length > 0} onClick={() => propose({
          title: `고정 종목 ${lineup.items.length}개 등록`, target: contest.name, path: commandsPath,
          body: { action: 'configure-monthly-lineup', competitionId: contest.id, expectedVersion: contest.version, data: { fingerprint: lineup.fingerprint } },
          warning: '등록한 종목과 종료 평가 방식은 바꾸거나 지울 수 없습니다.',
        })}>종목 등록 내용 확인</button>
      </div>
    </>}
  </>
}
function ApprovalSteps({ contest, lineup }: { contest: Competition; lineup: MonthlyLineup }) {
  const { locked, propose } = useAdminCommands()
  const [input, setInput] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [review, setReview] = useState<{ preview: MonthlyPreview; publishAt: string; immediate: boolean } | null>(null)
  const { plan } = lineup
  const problems = review ? previewProblems(contest, lineup, review.preview, review.publishAt) : []
  if (plan === undefined) problems.push('서버가 승인 여부를 알려 주지 않아 이미 승인됐는지 확인할 수 없습니다.')
  const ready = lineup.registered && contest.status === 'draft'
  async function preview() {
    const publishAt = kstInstant(input)
    setReview(null); setError('')
    if (!publishAt) return setError('공개 시각을 입력하세요.')
    if (Date.parse(publishAt) > Date.parse(contest.startsAt)) return setError('공개 시각은 대회 시작보다 늦을 수 없습니다.')
    setBusy(true)
    try {
      const result = await memberApi<MonthlyPreview>(`${commandsPath}/preview`, { method: 'POST', body: {
        commandId: crypto.randomUUID(), action: 'approve-monthly', competitionId: contest.id, expectedVersion: contest.version, reason: '월간 대회 승인 미리보기', data: { publishAt },
      } })
      setReview({ preview: result, publishAt, immediate: Date.parse(publishAt) <= Date.now() })
    } catch (e) { setError(adminError(e)) } finally { setBusy(false) }
  }
  if (plan) return <>
    <Step number={2} title="승인 미리보기" state="done" />
    <Step number={3} title="승인" state="done">
      <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>공개 시각 (KST)</dt><dd>{adminTime(plan.publishAt)}</dd></div><div><dt>대회 상태</dt><dd>{contestStatusLabel(contest.status)}</dd></div></dl>
      <p className="admin-note">공개, 시작, 종료는 서버가 정해진 시각에 진행합니다. 승인한 대회의 이름과 설정은 바꿀 수 없습니다.</p>
    </Step>
  </>
  const terms = review?.preview.terms
  return <>
    <Step number={2} title="승인 미리보기" state={!ready ? 'waiting' : review && !problems.length ? 'done' : 'current'}>
      {ready && <>
        <form className="admin-form" onSubmit={e => { e.preventDefault(); void preview() }}>
          <label>공개 시각 (KST)<input type="datetime-local" required disabled={busy || locked} value={input} onChange={e => { setInput(e.target.value); setReview(null); setError('') }} /></label>
          <p className="admin-helper">대회 시작({adminTime(contest.startsAt)})보다 늦지 않게 정하세요. 이 시각부터 참가 신청을 받습니다.</p>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <div className="admin-form-actions justify-end"><button type="submit" className="admin-button justify-center whitespace-nowrap" disabled={busy || locked}>{busy ? '불러오는 중…' : '미리보기'}</button></div>
        </form>
        {review && terms && <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4" aria-label="승인할 내용">
          <div><dt>대회</dt><dd>{terms.name ?? '—'}</dd></div>
          <div><dt>기간 (KST)</dt><dd>{adminTime(terms.start)} ~ {adminTime(terms.end)}</dd></div>
          <div><dt>공개 시각 (KST)</dt><dd>{adminTime(review.preview.data.publishAt)}</dd></div>
          <div><dt>종목 수</dt><dd>{terms.spots?.length ?? 0}개</dd></div>
          <div><dt>시작금 (KRW)</dt><dd>{adminAmount(terms.capital?.initial_capital)}</dd></div>
          <div><dt>종료 평가</dt><dd>{terms.finalValuation ? `${terms.finalValuation.method}, ${terms.finalValuation.max_quote_age_seconds}초` : '없음'}{lineup.exitRule && ' · 잔량 계속 매도'}</dd></div>
        </dl>}
        {review?.immediate && <p className="admin-warning" role="note"><strong>즉시 공개</strong> 공개 시각이 이미 지나, 승인하면 바로 공개됩니다.</p>}
      </>}
    </Step>
    <Step number={3} title="승인" state={ready && review && !problems.length ? 'current' : 'waiting'}>
      {ready && <>
        {problems.length > 0 && <Problems title="승인할 수 없습니다" items={problems} />}
        <div className="admin-form-actions justify-end"><button type="button" className="admin-button primary justify-center whitespace-nowrap" disabled={locked || busy || !review || problems.length > 0} onClick={() => {
          if (!review) return
          propose({
            title: '월간 대회 승인', target: contest.name, path: commandsPath,
            body: { action: 'approve-monthly', competitionId: contest.id, expectedVersion: contest.version, data: { publishAt: review.publishAt, fingerprint: review.preview.fingerprint } },
            warning: '승인하면 서버가 공개 시각에 대회를 공개하고 시작과 종료까지 자동으로 진행합니다. 승인은 되돌릴 수 없고, 대회 이름도 더 이상 바꿀 수 없으니 지금 확인하세요.',
          })
        }}>승인 내용 확인</button></div>
      </>}
    </Step>
  </>
}
export function AdminMonthlyApproval({ id }: { id: string }) {
  const { revision } = useAdminCommands()
  const contestRead = useAdminRead<Competition>(`/competitions/${encodeURIComponent(id)}`, revision)
  const lineupRead = useAdminRead<MonthlyLineup>(monthlyLineupPath(id), revision)
  const contest = contestRead.data, lineup = lineupRead.data
  const refresh = () => { contestRead.retry(); lineupRead.retry() }
  return <section className="admin-live-section" aria-label="월간 대회 승인">
    <ReadState read={contestRead} /><ReadState read={lineupRead} />
    {contest && lineup && <>
      <h2>{contest.name} 승인</h2>
      <p className="admin-helper">완료한 단계는 서버에 저장되어, 나중에 다시 열어도 이어서 할 수 있습니다.</p>
      <ol className="flex flex-col gap-8">
        <Step number={1} title="고정 종목 목록 등록" state={lineup.registered ? 'done' : 'current'}><LineupStep contest={contest} lineup={lineup} onRefresh={refresh} /></Step>
        <ApprovalSteps key={contest.version} contest={contest} lineup={lineup} />
      </ol>
      <button type="button" className="admin-text-button whitespace-nowrap" onClick={refresh}>승인 상태 새로고침</button>
    </>}
  </section>
}
