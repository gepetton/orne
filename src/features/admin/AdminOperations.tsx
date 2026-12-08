import { AdminMaintenance } from './AdminMaintenance'
import { AdminSystemUsage, type SystemUsage } from './AdminSystemUsage'
import { useState } from 'react'
import { adminTime, adminValue, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { stateLabels } from '../../lib/admin/fields'
import { PageHeading } from './AdminUI'
import { DataTable, PagedTable, ReadState, StateBadge } from './AdminLiveUI'
type Worker = { id: string; state: string; enabled: boolean; lastSuccessAt: string | null; lastOutcome: string | null; attentionRequired: boolean; failedTicks: number; degradedTicks: number; completedTicks: number }
type Run = { provider: string; operation: string; runId: string; status: string; recordsWritten: number; lastSucceededAt: string | null; errorCode: string | null; staleRunningCount: number }
type Workers = { localSchedulers: { scope: string; observedAt: string; items: Worker[] }; pendingWork: Record<string, number>; ingestion: { items: Run[] }; stream: { current: { state: string; updatedAt: string; expired: boolean; lastError: string | null } } }
export function AdminLiveOverview() {
  const { revision } = useAdminCommands()
  const overview = useAdminRead<Record<string, { total: number; active: number }>>('/overview', revision)
  const workers = useAdminRead<Workers>('/worker-status', revision)
  const systemUsage = useAdminRead<SystemUsage>('/system-usage', revision, 60_000)
  const entities: Record<string, string> = { member: '회원', asset: '자산', instrument: '계약', venue_market: '시장', macro_series: '경제지표', bot: '봇' }
  const status = workers.data
  return <><PageHeading title="운영 현황"><button className="admin-button justify-center whitespace-nowrap" onClick={() => { overview.retry(); workers.retry(); systemUsage.retry() }}>현황 새로고침</button></PageHeading>
    <AdminMaintenance />
    <AdminSystemUsage read={systemUsage} />
    <section className="admin-live-section">
      <header className="admin-section-heading justify-between">
        <h2>현재 API 프로세스의 작업</h2>
        {status && <span className="admin-helper">조회 {adminTime(status.localSchedulers.observedAt)} KST</span>}
      </header>
      <p className="admin-helper">다른 수집 프로세스의 생존 여부를 나타내지 않습니다.</p>
      <ReadState read={workers} />
      {status && <DataTable<Worker> items={status.localSchedulers.items} rowKey={r => r.id} label="현재 프로세스 작업 상태" columns={[
        { label: '작업', render: r => r.id },
        { label: '상태', render: r => !r.enabled ? <StateBadge value="disabled" label="비활성" /> : <StateBadge value={r.state} label={stateLabels[r.state] ?? r.state} /> },
        { label: '마지막 성공 (KST)', render: r => adminTime(r.lastSuccessAt) },
        { label: '실행', numeric: true, render: r => adminValue(r.completedTicks) },
        { label: '실패', numeric: true, render: r => adminValue(r.failedTicks) },
        { label: '부분 실패', numeric: true, render: r => adminValue(r.degradedTicks) },
        { label: '점검', render: r => r.attentionRequired ? <strong className="admin-attention-text">확인 필요</strong> : '—' },
      ]} />}
    </section>
    {status && <>
      <section className="admin-live-section">
        <h2>수집 기록</h2>
        <DataTable<Run> items={status.ingestion.items} rowKey={r => `${r.provider}:${r.operation}`} label="수집 기록" columns={[
          { label: '원천', render: r => <span>{r.provider}<small>{r.operation}</small></span> },
          { label: '상태', render: r => <StateBadge value={r.status} label={stateLabels[r.status] ?? r.status} /> },
          { label: '최근 성공 (KST)', render: r => adminTime(r.lastSucceededAt) },
          { label: '저장 건수', numeric: true, render: r => adminValue(r.recordsWritten) },
          { label: '오류 코드', render: r => adminValue(r.errorCode) },
          { label: '장시간 실행', numeric: true, render: r => adminValue(r.staleRunningCount) },
        ]} />
      </section>
      <section className="admin-live-section">
        <h2>공유 DB의 스트림 기록</h2>
        <dl className="admin-metadata flex flex-wrap items-baseline gap-x-6 gap-y-1.5 text-[13px]">
          <div><dt>기록 상태</dt><dd>{stateLabels[status.stream.current.state] ?? status.stream.current.state}</dd></div>
          <div><dt>임대</dt><dd>{status.stream.current.expired ? '만료' : '유효'}</dd></div>
          <div><dt>갱신 (KST)</dt><dd>{adminTime(status.stream.current.updatedAt)}</dd></div>
          {status.stream.current.lastError && <div><dt>최근 오류</dt><dd>{status.stream.current.lastError}</dd></div>}
        </dl>
        <p className="admin-helper">공유 DB에 저장된 임대 기록입니다. 실제 스트림 연결 여부는 원격 프로세스에서 확인하세요.</p>
        <details><summary>대기 작업 수</summary><pre className="admin-json max-h-80 max-w-xl overflow-auto break-all whitespace-pre-wrap [background:var(--ad-canvas)]">{JSON.stringify(status.pendingWork, null, 2)}</pre></details>
      </section>
    </>}
    <section className="admin-live-section admin-inventory">
      <h2>등록 현황</h2>
      <ReadState read={overview} />
      {overview.data && <dl className="admin-live-metrics grid gap-3">{Object.entries(entities).map(([key, label]) => <div key={key}>
        <dt>{label}</dt><dd><strong>{adminValue(overview.data?.[key]?.total)}</strong><small>활성 {adminValue(overview.data?.[key]?.active)}</small></dd>
      </div>)}</dl>}
    </section>
  </>
}
type Audit = { commandId: string; source: string; actor: string; entity: string; entityId: string; action: string; reason: string; createdAt: string; before: unknown; after: unknown }
export function AdminLiveActivity() {
  return <><PageHeading title="변경 이력" /><PagedTable<Audit> path="/audit" cursorParam="cursor" rowKey={r => `${r.source}:${r.commandId}`} label="변경 이력" columns={[{ label: '시각 (KST)', render: r => adminTime(r.createdAt) }, { label: '처리자', render: r => r.actor }, { label: '작업', render: r => r.action }, { label: '대상', render: r => <span>{r.entity}<small>{r.entityId}</small></span> }, { label: '사유', render: r => r.reason }, { label: '변경 내용', render: r => <details><summary>전후 보기</summary><pre className="admin-json max-h-80 max-w-xl overflow-auto break-all whitespace-pre-wrap [background:var(--ad-canvas)]">{JSON.stringify({ before: r.before, after: r.after }, null, 2)}</pre></details> }]} /></>
}
type Job = { id: string; provider: string; status: string; attempts: number; requestedAt: string; finishedAt: string | null; errorCode: string | null }
export function AdminIngestionJobs() {
  const { propose, locked } = useAdminCommands(), [provider, setProvider] = useState('binance')
  return <section className="admin-live-section"><h2>수집 요청</h2><p className="admin-helper">요청을 대기열에 등록합니다. 수집 완료 여부는 아래 실행 결과에서 확인하세요.</p><div className="admin-toolbar admin-form"><label>수집 원천<select value={provider} onChange={e => setProvider(e.target.value)}>{['binance', 'upbit', 'ecb', 'treasury', 'bls', 'bls-calendar', 'bea', 'bea-calendar', 'fed-calendar', 'nyfed', 'ecos', 'hyperliquid'].map(p => <option key={p}>{p}</option>)}</select></label><button className="admin-button justify-center whitespace-nowrap" disabled={locked} onClick={() => propose({ title: '수집 대기열 등록', path: '/admin/ingestion-jobs', body: { provider } })}>수집 요청</button></div><PagedTable<Job> path="/ingestion-jobs" rowKey={r => r.id} label="수집 요청 목록" columns={[{ label: '원천', render: r => r.provider }, { label: '상태', render: r => <StateBadge value={r.status} label={stateLabels[r.status] ?? r.status} /> }, { label: '요청 (KST)', render: r => adminTime(r.requestedAt) }, { label: '시도 횟수', render: r => r.attempts }, { label: '결과', render: r => <span>{adminValue(r.errorCode)}<small>{adminTime(r.finishedAt)}</small></span> }]} /></section>
}
