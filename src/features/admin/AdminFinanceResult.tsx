import { adminValue } from '../../lib/admin/api'
import { fieldValue } from '../../lib/admin/fields'
import { financeLabels, type FinanceResultKind } from '../../lib/admin/finance'
export function FinanceFacts({ value }: { value: Record<string, unknown> }) {
  return <dl className="admin-review-fields flex flex-col gap-3">{Object.entries(value).filter(([k]) => k !== 'items').map(([key, entry]) => <div key={key}><dt>{financeLabels[key] ?? key}</dt><dd>{entry === null ? '—' : typeof entry === 'object' ? <pre className="admin-json max-h-80 max-w-xl overflow-auto break-all whitespace-pre-wrap [background:var(--ad-canvas)]">{JSON.stringify(entry, null, 2)}</pre> : adminValue(fieldValue(key, entry))}</dd></div>)}</dl>
}
export function AdminFinanceResult({ kind, result }: { kind: FinanceResultKind; result: unknown }) {
  const data = result && typeof result === 'object' && !Array.isArray(result) ? result as Record<string, unknown> : { result }
  return <div className="admin-dialog-body admin-form">
    {kind === 'evidence' && <p className="admin-note">펀딩 원자료 등록 결과입니다. 재고 확정이나 금액 정산은 실행하지 않았습니다.</p>}
    {kind === 'seal' && <p className="admin-note">펀딩 증거 구성을 확정했습니다. 증거금 정산은 별도입니다.</p>}
    {kind === 'dividend' && <p className="admin-note">배당 일정 기록 결과입니다. 배당 금액 지급이나 과거 체결 변경은 실행하지 않았습니다.</p>}
    {kind === 'settlement' && <p className={data.requestedThroughComplete === true && data.liquidationRequired === false ? 'admin-note' : 'admin-error'} role="status">{data.requestedThroughComplete === true ? '요청 범위 정산 완료.' : data.requestedThroughComplete === false ? '요청 범위 일부만 정산됐습니다.' : '정산 완료 여부를 확인할 수 없습니다.'} {data.liquidationRequired === true ? '청산이 필요합니다. 후속 이벤트를 임의로 정산하지 마세요.' : data.liquidationRequired === false ? '이 정산 결과의 청산 요구는 없습니다.' : '청산 상태를 확인하세요.'}</p>}
    {kind === 'liquidation' && <p className="admin-note">서버가 반환한 청산 영수증입니다. 반환액과 증거금 초과 손실을 구분해 확인하세요.</p>}
    <FinanceFacts value={data} />
    {Array.isArray(data.items) && <section><h3>정산 영수증 {data.items.length}개</h3>{data.items.map((item, i) => <details key={i}><summary>{item.rateType ? String(fieldValue('rateType', item.rateType)) : '영수증'} <small>({String(item.id ?? i + 1)})</small></summary><FinanceFacts value={item} /></details>)}</section>}
  </div>
}
