import { useState } from 'react'
import { adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import type { Competition } from '../../lib/admin/products'
import type { EvidencePage } from '../../lib/admin/finance'
import { contestStatusLabel, optionLabel } from '../../lib/admin/fields'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { PageHeading } from './AdminUI'
import { PagedTable, ReadState, StateBadge } from './AdminLiveUI'
import { AdminFundingEvidence } from './AdminFundingEvidence'
import { AdminDividendWindows } from './AdminDividendWindows'
import { AdminPositionOperations } from './AdminPositionOperations'
type Mode = 'evidence' | 'dividends' | 'settlements' | 'liquidations'
function ProductFinance({ competitionId, mode }: { competitionId: string; mode: 'evidence' | 'dividends' }) {
  const { revision, locked } = useAdminCommands()
  const [product, setProduct] = useState<{ id: string; code: string } | null>(null)
  const binding = useAdminRead<EvidencePage>(product ? `/funding-evidence?competitionId=${competitionId}&productRuleId=${product.id}&rateType=Regular&limit=1` : null, revision)
  return <><PagedTable<{ id: string; code: string; currency: string; costSourceConfigured: boolean }> path={`/competitions/${competitionId}/perpetual-products`} rowKey={r => r.id} label="정산 상품 선택" columns={[
    { label: '선물 상품', render: r => <span>{r.code}<small>{r.id}</small></span> }, { label: '통화', render: r => r.currency }, { label: '펀딩 연결', render: r => r.costSourceConfigured ? '설정됨' : '미설정' }, { label: '관리', render: r => <button disabled={locked} className="admin-text-button whitespace-nowrap" onClick={() => setProduct(r)}>상품 선택</button> },
  ]} /><ReadState read={binding} />{product && binding.data && <section className="admin-live-section" key={`${product.id}:${mode}:${revision}`}><h2>{product.code}</h2><dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>원천 정책</dt><dd>{binding.data.binding.source.policyId}</dd></div><div><dt>원천 키</dt><dd>{binding.data.binding.source.sourceKey}</dd></div><div><dt>데이터 구분</dt><dd>{optionLabel(binding.data.binding.source.origin)}</dd></div><div><dt>통화</dt><dd>{binding.data.binding.currency}</dd></div></dl>{mode === 'evidence' ? <AdminFundingEvidence binding={binding.data.binding} /> : <AdminDividendWindows binding={binding.data.binding} />}</section>}</>
}
export function AdminFinance() {
  const { locked } = useAdminCommands()
  const [picker, setPicker] = useState(false), [contest, setContest] = useState<Competition | null>(null), [mode, setMode] = useState<Mode>('evidence')
  const tabs: { id: Mode; label: string }[] = [{ id: 'evidence', label: '펀딩 원자료' }, { id: 'dividends', label: '배당 일정' }, { id: 'settlements', label: '펀딩 정산' }, { id: 'liquidations', label: '청산' }]
  return <><PageHeading title="금융 운영"><button className="admin-button justify-center whitespace-nowrap" disabled={locked} onClick={() => setPicker(true)}>대회 선택</button></PageHeading>
    {contest ? <><h2>{contest.name}</h2><p className="admin-helper">{contest.id}</p><div className="admin-tabs" role="group" aria-label="금융 운영 종류">{tabs.map(t => <button disabled={locked} key={t.id} aria-pressed={mode === t.id} onClick={() => setMode(t.id)}>{t.label}</button>)}</div>{mode === 'evidence' || mode === 'dividends' ? <ProductFinance key={`${contest.id}:${mode}`} competitionId={contest.id} mode={mode} /> : <AdminPositionOperations key={`${contest.id}:${mode}`} competitionId={contest.id} mode={mode} />}</> : <div className="admin-empty admin-empty-panel flex-col justify-center text-(--ad-muted)"><strong>선택한 대회가 없습니다</strong><span>오른쪽 위 <b>대회 선택</b>에서 대회를 고르면 펀딩 원자료, 배당 일정, 펀딩 정산, 청산을 처리할 수 있습니다.</span></div>}
    {picker && <FeatureDialog title="금융 운영 대회 선택" onClose={() => setPicker(false)}><div className="admin-dialog-body"><PagedTable<Competition> path="/competitions" label="금융 운영 대회 목록" rowKey={r => r.id} columns={[
      { label: '대회', render: r => <span>{r.name}<small>{adminTime(r.startsAt)}</small></span> }, { label: '상태', render: r => <StateBadge value={r.status} label={contestStatusLabel(r.status)} /> }, { label: '선택', render: r => <button className="admin-text-button whitespace-nowrap" onClick={() => { setContest(r); setPicker(false) }}>선택</button> },
    ]} /></div></FeatureDialog>}
  </>
}
