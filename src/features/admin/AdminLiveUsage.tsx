import { useState } from 'react'
import { adminAmount, adminTime, useAdminRead } from '../../lib/admin/api'
import { optionLabel } from '../../lib/admin/fields'
import { useAdminCommands } from '../../lib/admin/command-context'
import { PageHeading } from './AdminUI'
import { DataTable, PagedTable, ReadState } from './AdminLiveUI'
type Day = { provider: string; scope: string; day: string; attempts: number; httpSuccess: number; httpErrors: number; rateLimited: number; timeouts: number; unresolved: number; knownRequestWeight: number | null; unknownWeightAttempts: number; latestReportedIpWeight1m: number | null; reportedAt: string | null }
type Usage = { month: string; attempts: number; firstRecordedAttempt: string | null; days: Day[] }
type Budget = { budget: { id: string; provider: string; scope: string; period: string; unit: string; limit: number; enforce: boolean }; windowStart: string; windowEnd: string; used: number | null; remaining: number | null; thresholdReached: boolean; exhausted: boolean; measurement: string }
type Alert = { id: string; budgetId: string; kind: string; used: number | null; limit: number; createdAt: string; acknowledgedAt: string | null }
export function AdminLiveUsage() {
  const { revision, propose, locked } = useAdminCommands()
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [provider, setProvider] = useState('')
  const path = `/request-usage?month=${month}${provider ? `&provider=${provider}` : ''}`
  const usage = useAdminRead<Usage>(month ? path : null, revision)
  return <>
    <PageHeading title="호출량과 한도" />
    <div className="admin-toolbar admin-form">
      <label>집계 월 (UTC)<input type="month" min="2000-01" max="2099-12" value={month} onChange={e => setMonth(e.target.value)} /></label>
      <label>제공처<select value={provider} onChange={e => setProvider(e.target.value)}>
        <option value="">전체</option>
        {['binance', 'upbit', 'ecb', 'treasury', 'bls', 'bls-calendar', 'bea', 'bea-calendar', 'fed-calendar', 'nyfed', 'ecos', 'hyperliquid', 'krx', 'eia'].map(p => <option key={p}>{p}</option>)}
      </select></label>
      <button className="admin-button justify-center whitespace-nowrap" onClick={usage.retry}>새로고침</button>
    </div>
    <p className="admin-note">오르네 수집기가 계측한 요청만 집계합니다. 제공처 계정의 전체 사용량이나 실제 잔여 쿼터가 아닙니다.</p>
    <section className="admin-live-section">
      <header className="admin-section-heading justify-between">
        <h2>월간 요청{usage.data && <span className="admin-heading-count">{usage.data.attempts.toLocaleString('ko-KR')}회</span>}</h2>
        {usage.data?.firstRecordedAttempt && <span className="admin-helper">계측 시작 {adminTime(usage.data.firstRecordedAttempt)} KST</span>}
      </header>
      <ReadState read={usage} />
      {usage.data && <DataTable<Day> items={usage.data.days} rowKey={r => `${r.provider}:${r.scope}:${r.day}`} label="일별 요청 집계" columns={[
        { label: '원천', render: r => <span>{r.provider}<small>{r.scope}</small></span> },
        { label: '날짜 (UTC)', render: r => r.day },
        { label: '요청', numeric: true, render: r => r.attempts.toLocaleString('ko-KR') },
        { label: '성공', numeric: true, render: r => r.httpSuccess.toLocaleString('ko-KR') },
        { label: 'HTTP 오류', numeric: true, render: r => r.httpErrors.toLocaleString('ko-KR') },
        { label: '호출 제한', numeric: true, render: r => r.rateLimited.toLocaleString('ko-KR') },
        { label: '시간 초과', numeric: true, render: r => r.timeouts.toLocaleString('ko-KR') },
        { label: '미확정', numeric: true, render: r => r.unresolved.toLocaleString('ko-KR') },
        { label: '가중치', numeric: true, render: r => <span>{adminAmount(r.knownRequestWeight)}<small>미확인 {adminAmount(r.unknownWeightAttempts)}회</small></span> },
        { label: 'IP 가중치 (1분)', numeric: true, render: r => <span>{adminAmount(r.latestReportedIpWeight1m)}{r.reportedAt && <small>{adminTime(r.reportedAt)}</small>}</span> },
      ]} />}
    </section>
    <section className="admin-live-section">
      <h2>활성 운영 예산</h2>
      <PagedTable<Budget> path="/request-budgets/status" rowKey={r => r.budget.id} label="운영 예산 사용 현황" columns={[
        { label: '예산', render: r => <span>{r.budget.id}<small>{r.budget.provider} ({r.budget.scope})</small></span> },
        { label: '기간 및 단위', render: r => <span>{optionLabel(r.budget.period)}<small>{optionLabel(r.budget.unit)}</small></span> },
        { label: '집계', numeric: true, render: r => adminAmount(r.used) },
        { label: '설정 한도', numeric: true, render: r => r.budget.limit.toLocaleString('ko-KR') },
        { label: '예산 잔여', numeric: true, render: r => r.remaining === null ? '계산 불가' : r.remaining.toLocaleString('ko-KR') },
        { label: '상태', render: r => r.used === null ? '가중치 미확인' : r.exhausted ? <strong className="admin-attention-text">한도 도달</strong> : r.thresholdReached ? '주의 기준 도달' : '기준 미만' },
        { label: '요청 차단', render: r => r.budget.enforce ? '적용' : '관측만' },
      ]} />
    </section>
    <section className="admin-live-section">
      <h2>호출량 알림</h2>
      <PagedTable<Alert> path="/usage-alerts" cursorParam="before" rowKey={r => r.id} label="호출량 알림" columns={[
        { label: '시각 (KST)', render: r => adminTime(r.createdAt) },
        { label: '예산', render: r => <span>{r.budgetId}<small>{optionLabel(r.kind)}</small></span> },
        { label: '집계', numeric: true, render: r => adminAmount(r.used) },
        { label: '한도', numeric: true, render: r => r.limit.toLocaleString('ko-KR') },
        { label: '확인', render: r => r.acknowledgedAt ? adminTime(r.acknowledgedAt) : <button className="admin-button justify-center whitespace-nowrap" disabled={locked} onClick={() => propose({ title: '호출량 알림 확인', path: '/admin/usage-alerts/acknowledge', body: { alertId: r.id } })}>확인 기록</button> },
      ]} />
    </section>
  </>
}
