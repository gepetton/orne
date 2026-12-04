import type { OrderPriceFilters } from "../../lib/account/order-price-filters"
import { Link } from 'react-router-dom'
import { adminValue, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { PagedTable, ReadState } from './AdminLiveUI'

export type PersonalSourceRule = OrderPriceFilters & { id: string; code: string; marketId: string; currency: string; unit: string; quantityStep: string; maxQuantity: string; executionFeeRate: string }
type Registration = { sourceRuleId: string; enabled: boolean; product: { id: string; code: string; marketId: string; currency: string; unit: string; quantityStep: string; maxQuantity: string; feeRate: string } }

export function PersonalProductReview({ rule, onClose }: { rule: PersonalSourceRule; onClose: () => void }) {
  const { revision, locked, propose } = useAdminCommands()
  const read = useAdminRead<{ registration: Registration | null }>(`/personal-products/active?marketId=${encodeURIComponent(rule.marketId)}`, revision)
  const current = read.data?.registration
  const same = current?.sourceRuleId === rule.id
  return <FeatureDialog title="개인 모의매매 상품 등록" onClose={onClose}><div className="admin-dialog-body admin-form">
    <p>선택한 일반매매 규칙을 개인 모의매매에 적용합니다. 현금 예치금, 레버리지, 공매도는 적용되지 않습니다.</p>
    <dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4">
      <div><dt>상품</dt><dd>{rule.code}<small className="block">{rule.marketId}</small></dd></div>
      <div><dt>거래 통화</dt><dd>{rule.currency}</dd></div>
      <div><dt>수량 단위</dt><dd>{rule.quantityStep} {rule.unit}</dd></div>
      <div><dt>최대 수량</dt><dd>{rule.maxQuantity}</dd></div>
      <div><dt>지정가 최소 수량</dt><dd>{rule.minQuantity ?? '미설정'}</dd></div>
      <div><dt>시장가 최소 수량</dt><dd>{rule.marketMinQuantity ?? '미설정'}</dd></div>
      <div><dt>시장가 최대 수량</dt><dd>{rule.marketMaxQuantity ?? '미설정'}</dd></div>
      <div><dt>가격 단위</dt><dd>{rule.priceTick ?? '미설정'}</dd></div>
      <div><dt>최소 주문금액</dt><dd>{rule.minNotional == null ? '미설정' : `${rule.minNotional} ${rule.currency}`}</dd></div>
      <div><dt>거래 수수료율</dt><dd>{rule.executionFeeRate}</dd></div>
    </dl>
    <ReadState read={read} />
    {read.data && <p className="admin-note">{same ? '이미 동일한 규칙이 개인매매에 등록돼 있습니다.' : current ? `현재 ${current.product.code} 규칙을 대체합니다. 기존 보유와 체결 기록은 유지합니다. 이전 규칙의 대기 주문은 다음 매칭 처리에서 취소되므로 다시 주문해야 합니다.` : '현재 이 시장에는 개인매매 상품이 없습니다.'}</p>}
    <p className="admin-helper">수수료율은 비율로 표시합니다 (1% = 0.01). 서버에서 계약 단위, 원천 권한, 최신 호가를 다시 확인합니다.</p>
    <div className="admin-form-actions justify-end"><button className="admin-button justify-center whitespace-nowrap" onClick={onClose}>닫기</button><button className="admin-button primary justify-center whitespace-nowrap" disabled={!read.data || same || locked} onClick={() => {
      if (!read.data) return
      propose({ title: `${rule.code} 개인매매 등록`, path: '/admin/personal-products/commands', body: { action: 'install', data: { sourceRuleId: rule.id, expectedActiveProductId: current?.product.id ?? null } } }); onClose()
    }}>등록 내용 확인</button></div>
  </div></FeatureDialog>
}

export function AdminPersonalProducts() {
  return <section className="admin-live-section" aria-label="개인 모의매매 상품">
    <h2>개인 모의매매 상품</h2><p className="admin-helper"><Link className="admin-text-button whitespace-nowrap" to="/admin/competitions">월간 대회</Link>의 거래 상품에서 일반매매 규칙을 선택해 등록할 수 있습니다.</p>
    <PagedTable<Registration> path="/personal-products" label="개인 모의매매 상품 목록" rowKey={r => r.product.id} columns={[
      { label: '상품 / 시장', render: r => <span>{r.product.code}<small>{r.product.marketId}</small></span> },
      { label: '상태', render: r => r.enabled ? '활성' : '이전 규칙' },
      { label: '통화', render: r => r.product.currency },
      { label: '수량 단위', numeric: true, render: r => <span>{r.product.quantityStep}<small>{r.product.unit}</small></span> },
      { label: '최대 수량', numeric: true, render: r => r.product.maxQuantity },
      { label: '수수료율', numeric: true, render: r => r.product.feeRate },
      { label: '등록 근거', render: r => <details><summary>규칙 확인</summary><dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>원본 규칙 ID</dt><dd>{adminValue(r.sourceRuleId)}</dd></div><div><dt>개인매매 상품 ID</dt><dd>{r.product.id}</dd></div></dl></details> },
    ]} />
  </section>
}
