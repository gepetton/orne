import { useState } from 'react'
import { adminValue, useAdminRead, type RegistryRecord } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { productFields, productInput, productLabels, validateBatch, type Competition, type ProductInput } from '../../lib/admin/products'
import { isMonthlyDraft } from '../../lib/admin/monthly'
import { contestStatusLabel, fieldValue } from '../../lib/admin/fields'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { PagedTable, ReadState } from './AdminLiveUI'
import { PersonalProductReview, type PersonalSourceRule } from './AdminPersonalProducts'
function MarketPicker({ onChoose, onClose }: { onChoose: (id: string) => void; onClose: () => void }) {
  const [input, setInput] = useState(''), [query, setQuery] = useState('')
  const path = `/registries/market?state=active&query=${encodeURIComponent(query)}`
  return <FeatureDialog title="거래 시장 선택" onClose={onClose}><div className="admin-dialog-body">
    <form className="admin-toolbar" onSubmit={e => { e.preventDefault(); setQuery(input.trim()) }}><label className="admin-search h-[38px] w-[340px] items-center text-(--ad-muted) [background:var(--ad-surface)]">시장 검색<input type="search" maxLength={80} value={input} onChange={e => setInput(e.target.value)} /></label><button className="admin-button justify-center whitespace-nowrap">검색</button></form>
    <PagedTable<RegistryRecord> key={path} path={path} label="거래 시장 목록" rowKey={r => r.id} columns={[
      { label: '시장', render: r => <span>{adminValue(r.data.upstream_symbol)}<small>{r.id}</small></span> },
      { label: '제공처 / 통화', render: r => <span>{adminValue(r.data.provider)}<small>{adminValue(r.data.quote_currency)}</small></span> },
      { label: '선택', render: r => <button className="admin-text-button whitespace-nowrap" disabled={r.data.role !== 'instrument_price' || !r.data.instrument_id} onClick={() => { onChoose(r.id); onClose() }}>선택</button> },
    ]} />
    <p className="admin-helper">상품 가격 시장만 선택할 수 있습니다. 수집 활성화와 모의체결 권한은 별개입니다.</p>
  </div></FeatureDialog>
}
type DraftItem = { product: ProductInput; values: Record<string, string>; marketId: string }
function ProductEditor({ contest }: { contest: Competition }) {
  const { revision, locked, propose } = useAdminCommands()
  const [marketId, setMarketId] = useState(''), [picker, setPicker] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({}), [drafts, setDrafts] = useState<DraftItem[]>([])
  const [editing, setEditing] = useState<number | null>(null), [error, setError] = useState('')
  const recordPath = (entity: string, id: string) => id ? `/registries/${entity}/record?id=${encodeURIComponent(id)}` : null
  const market = useAdminRead<RegistryRecord>(recordPath('market', marketId), revision)
  const instrumentId = String(market.data?.data.instrument_id ?? '')
  const instrument = useAdminRead<RegistryRecord>(recordPath('instrument', instrumentId), revision)
  const assetId = String(instrument.data?.data.asset_id ?? '')
  const asset = useAdminRead<RegistryRecord>(recordPath('asset', assetId), revision)
  const binding = market.data && instrument.data && asset.data ? { marketId, assetId, currency: String(market.data.data.quote_currency) } : null
  const valid = !!binding && market.data?.data.enabled === true && market.data.data.role === 'instrument_price' && instrument.data?.data.enabled === true && asset.data?.data.enabled === true && instrument.data.data.unit_status === 'verified'
  function reset() { setValues({}); setMarketId(''); setEditing(null); setError('') }
  function add() {
    if (!binding || !valid) return
    try {
      const item = { product: productInput(values, binding), values: { ...values }, marketId }
      const next = editing === null ? [...drafts, item] : drafts.map((d, i) => i === editing ? item : d)
      validateBatch(next.map(d => d.product)); setDrafts(next); reset()
    } catch (e) { setError(e instanceof Error ? e.message : '상품 규칙을 확인하세요.') }
  }
  function review() {
    try {
      const products = drafts.map(d => d.product); validateBatch(products)
      propose({ title: `일반매매 상품 ${products.length}개 등록`, path: '/admin/competitions/commands', body: { action: 'configure-spot', competitionId: contest.id, expectedVersion: contest.version, data: { products } } })
    } catch (e) { setError(e instanceof Error ? e.message : '상품 규칙을 확인하세요.') }
  }
  return <div className="admin-product-editor"><h3>일반매매 상품 등록 전 초안</h3>
    <p className="admin-note">등록 후 규칙은 변경할 수 없습니다. 수수료율은 비율로 입력합니다 (1% = 0.01). 통화 소수 자릿수도 등록 시 고정됩니다. 서버에서 원천 권한, 계약 단위, 최신 호가를 확인합니다.</p>
    <form className="admin-form" onSubmit={e => { e.preventDefault(); add() }}><fieldset disabled={locked} className="admin-product-fields flex min-w-0 flex-col gap-5">
      <div className="flex items-center gap-3"><button type="button" className="admin-button justify-center whitespace-nowrap" onClick={() => setPicker(true)}>거래 시장 선택</button><span className="admin-helper">{marketId || '선택한 시장 없음'}</span></div>
      {[market, instrument, asset].map((read, i) => <ReadState key={i} read={read} />)}
      {binding && <><dl className="admin-facts grid grid-cols-2 gap-x-6 gap-y-4"><div><dt>자산</dt><dd>{adminValue(asset.data?.data.name_ko)}<small className="block">{binding.assetId}</small></dd></div><div><dt>계약</dt><dd>{instrumentId}</dd></div><div><dt>거래 통화</dt><dd>{binding.currency}</dd></div><div><dt>수량 단위</dt><dd>{adminValue(instrument.data?.data.unit)}</dd></div></dl>{!valid && <p className="admin-error" role="alert">자산, 계약, 가격 시장이 활성 상태이고 계약 단위가 검증돼 있어야 합니다.</p>}</>}
      <div className="grid grid-cols-2 gap-4">{productFields.map(f => <label key={f.key}>{f.label}<input aria-label={f.label} required maxLength={200} inputMode={f.kind === 'integer' ? 'numeric' : f.kind === 'decimal' ? 'decimal' : undefined} value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} /></label>)}</div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="admin-form-actions justify-end"><button type="button" className="admin-button justify-center whitespace-nowrap" onClick={reset}>입력 비우기</button><button type="submit" className="admin-button justify-center whitespace-nowrap" disabled={!valid || (drafts.length >= 100 && editing === null)}>{editing === null ? '등록 목록에 추가' : '초안 수정 완료'}</button></div>
    </fieldset></form>
    {drafts.length > 0 && <section className="admin-live-section" aria-label="등록 예정 상품"><h3>등록 예정 {drafts.length}개</h3><ul className="admin-product-drafts flex flex-col gap-3">{drafts.map((d, i) => <li key={String(d.product.code)}><span><strong>{d.product.code}</strong><small>{d.marketId}</small><small>통화 {d.product.currency}, 수량 단위 {d.product.quantityStep}, 수수료율 {d.product.executionFeeRate}</small></span><button disabled={locked} className="admin-text-button whitespace-nowrap" onClick={() => { setValues(d.values); setMarketId(d.marketId); setEditing(i); setError('') }}>초안 수정</button><button disabled={locked} className="admin-text-button whitespace-nowrap" onClick={() => { setDrafts(ds => ds.filter((_, n) => n !== i)); reset() }}>제외</button></li>)}</ul>
      <div className="admin-form-actions justify-end"><button disabled={locked || editing !== null} className="admin-button primary justify-center whitespace-nowrap" onClick={review}>상품 등록 내용 확인</button></div><p className="admin-helper">목록의 {drafts.length}개만 한 번에 등록합니다. 입력 중인 값은 목록에 추가해야 포함됩니다. 하나라도 검증에 실패하면 전체 요청이 적용되지 않습니다.</p>
    </section>}
    {picker && <MarketPicker onClose={() => setPicker(false)} onChoose={setMarketId} />}
  </div>
}
const ruleLabels: Record<string, string> = { id: '규칙 ID', unit: '수량 단위 이름', instrumentId: '계약 ID', executionInstrumentId: '체결 계약 ID', competitionId: '대회 ID' }
export function AdminCompetitionProducts({ id }: { id: string }) {
  const { revision, locked } = useAdminCommands()
  const [personal, setPersonal] = useState<PersonalSourceRule | null>(null)
  const read = useAdminRead<Competition>(`/competitions/${encodeURIComponent(id)}`, revision)
  const contest = read.data
  return <section className="admin-live-section" aria-label="대회 거래 상품 설정"><ReadState read={read} />{contest && <>
    <h2>{contest.name} 거래 상품</h2><p className="admin-helper">{contestStatusLabel(contest.status)}</p><p className="admin-helper">초안 대회에서도 등록된 금융 규칙은 변경할 수 없습니다.</p>
    <PagedTable<PersonalSourceRule> key={id} path={`/competitions/${encodeURIComponent(id)}/spot-products`} rowKey={r => r.id} label="일반매매 상품 규칙" columns={[
      { label: '상품', render: r => <span>{r.code}<small>{r.id}</small></span> }, { label: '통화', render: r => r.currency }, { label: '수량 단위', numeric: true, render: r => r.quantityStep }, { label: '최대 수량', numeric: true, render: r => r.maxQuantity }, { label: '거래 수수료율', numeric: true, render: r => r.executionFeeRate },
      { label: '등록 내용', render: r => <details><summary>규칙 확인</summary><dl className="admin-stored-fields">{Object.entries(r).filter(([, v]) => v === null || typeof v !== 'object').map(([k, v]) => <div key={k}><dt title={k}>{productLabels[k] ?? ruleLabels[k] ?? k}</dt><dd>{adminValue(fieldValue(k, v))}</dd></div>)}</dl></details> },
      { label: '개인매매', render: r => <button className="admin-text-button whitespace-nowrap" disabled={locked} onClick={() => setPersonal(r)}>개인매매에 등록</button> },
    ]} />
    {isMonthlyDraft(contest) ? <p className="admin-note">월간 대회의 상품은 월간 대회 승인에서 고정 목록으로 등록합니다.</p> : contest.status === 'draft' ? <ProductEditor key={`${id}:${contest.version}`} contest={contest} /> : <p className="admin-note">상품 추가는 초안 대회에서만 가능합니다. 공개된 대회의 상품 규칙은 조회만 할 수 있습니다.</p>}
  </>}{personal && <PersonalProductReview key={personal.id} rule={personal} onClose={() => setPersonal(null)} />}<button className="admin-text-button whitespace-nowrap" onClick={read.retry}>대회 상태 새로고침</button></section>
}
