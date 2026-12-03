export type Field = { key: string; label: string; type?: 'boolean' | 'integer' | 'decimal' | 'date' | 'url' | 'long'; options?: string[]; nullable?: boolean; initial?: string | boolean }
const f = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, ...extra })
const options = (key: string, label: string, values: string[], initial?: string) => f(key, label, { options: values, initial })
const enabled = f('enabled', '활성화', { type: 'boolean', initial: false })
const provider = f('provider', '제공처')
const names = [f('name_ko', '한국어 이름'), f('name_en', '영문 이름')]
const unit = f('unit', '단위'), policy = f('policy_id', '원천 정책 ID')
const permissions = ['unknown', 'allowed', 'conditional', 'disallowed']
export const entityNames: Record<string, string> = { member: '회원', asset: '자산', instrument: '계약', market: '시장', macro: '경제지표', policy: '원천 정책', 'usage-budget': '호출 예산', bot: '봇' }
export type RegistryEntity = keyof typeof registryFields
export const registryFields = {
  member: [options('status', '계정 상태', ['active', 'suspended'])],
  asset: [f('symbol', '티커'), ...names, options('category', '분류', ['equity', 'crypto', 'commodity', 'currency']), enabled],
  instrument: [f('asset_id', '자산 ID'), options('kind', '계약 종류', ['perpetual', 'spot_token']), f('namespace', '네임스페이스'), f('full_coin_id', '원천 계약 ID'), f('quote_currency', '표시 통화'), unit, options('unit_status', '단위 검증', ['unverified', 'verified']), f('share_equivalent', '주식 환산 배수', { type: 'decimal', nullable: true }), f('unit_evidence_url', '단위 검증 근거', { type: 'url', nullable: true }), f('unit_checked_on', '단위 확인일', { type: 'date', nullable: true }), enabled],
  market: [f('instrument_id', '계약 ID', { nullable: true }), provider, f('upstream_symbol', '원천 심볼'), f('base_currency', '기준 통화'), f('quote_currency', '표시 통화'), options('role', '시장 용도', ['instrument_price', 'stablecoin_cross', 'krw_conversion']), policy, enabled],
  macro: [provider, f('dataset', '데이터셋'), f('upstream_code', '원천 코드'), ...names, unit, options('frequency', '주기', ['daily', 'monthly', 'quarterly', 'annual']), options('seasonal_adjustment', '계절 조정', ['NA', 'SA', 'NSA']), f('base_period', '기준 기간', { nullable: true }), options('transformation', '변환 방식', ['level', 'percent_change', 'difference']), policy, enabled, options('origin', '산출 원천', ['provider', 'derived']), f('source_series_id', '기초 지표 ID', { nullable: true }), f('comparison_months', '비교 개월 (1 또는 12)', { type: 'integer', nullable: true }), f('calculation_version', '계산 버전', { nullable: true })],
  policy: [provider, f('name', '정책 이름'), f('source_url', '데이터 원천 URL', { type: 'url' }), f('evidence_url', '이용 근거 URL', { type: 'url' }), f('checked_on', '근거 확인일', { type: 'date' }), f('valid_until', '유효 종료 (ISO 8601, UTC)', { nullable: true }), f('attribution', '출처 표시 문구', { type: 'long' }), f('conditions', '이용 조건·결정 근거', { type: 'long' }), ...([['fetch_permission', '수집'], ['display', '표시'], ['derive', '파생'], ['cache', '캐시'], ['retain', '보관'], ['redistribute', '재배포'], ['simulate', '모의체결']] as const).map(([k, label]) => options(k, `${label} 권한`, permissions))],
  'usage-budget': [provider, f('scope', '수집 범위'), options('period', '예산 기간 (UTC)', ['month', 'day', 'hour', 'minute']), options('unit', '집계 단위', ['requests', 'weight']), f('limit_value', '요청 한도', { type: 'integer' }), f('warning_percent', '주의 기준 (%)', { type: 'integer', initial: '80' }), f('enforce', '한도 도달 시 요청 차단', { type: 'boolean', initial: false }), enabled],
  bot: [f('code', '봇 코드'), f('display_name', '표시 이름'), options('status', '봇 상태', ['disabled', 'active'])],
} satisfies Record<string, Field[]>
export function fieldLabel(key: string) { return ({ maintenance: '사이트 점검', sourceRuleId: '원본 일반매매 규칙 ID', expectedActiveProductId: '확인한 현재 개인매매 상품 ID' } as Record<string, string>)[key] ?? Object.values(registryFields).flat().find(field => field.key === key)?.label ?? key }
export const stateLabels: Record<string, string> = { active: '활성', disabled: '비활성', suspended: '정지', withdrawn: '탈퇴', allowed: '허용', conditional: '조건부', unknown: '미확인', disallowed: '금지', pending: '대기', running: '실행 중', succeeded: '성공', failed: '실패', draft: '초안', registration: '참가 접수', finished: '종료', cancelled: '취소', completed: '종료' }
