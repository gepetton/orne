import { adminTime } from './api'
export type Field = { key: string; label: string; type?: 'boolean' | 'integer' | 'decimal' | 'date' | 'url' | 'long'; options?: string[]; nullable?: boolean; initial?: string | boolean }
const f = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, ...extra })
const options = (key: string, label: string, values: string[], initial?: string) => f(key, label, { options: values, initial })
const enabled = f('enabled', '활성화', { type: 'boolean', initial: false })
const provider = f('provider', '제공처')
const names = [f('name_ko', '한국어 이름'), f('name_en', '영문 이름')]
const unit = f('unit', '단위'), policy = f('policy_id', '원천 정책 ID')
const permissions = ['unknown', 'allowed', 'conditional', 'disallowed']
export const entityNames: Record<string, string> = { member: '회원', asset: '자산', instrument: '계약', market: '시장', macro: '경제지표', policy: '원천 정책', 'usage-budget': '호출 예산', bot: '봇', chat: '채팅' }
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
export function fieldLabel(key: string) { return ({ maintenance: '사이트 점검', market: '마켓 공개', practice: '모의매매 공개', arena: 'Arena 공개', account: '로그인·회원 기능 공개', 'reserved-orders': '신규 예약 주문', 'exit-orders': '신규 손절·익절 설정', 'domestic-reference': '국내 종목 시세 통합', chat: '채팅 공개', news: '뉴스 공개', publishAt: '공개 시각 (KST)', fingerprint: '확인한 내용의 지문', sourceRuleId: '원본 일반매매 규칙 ID', expectedActiveProductId: '확인한 현재 개인매매 상품 ID' } as Record<string, string>)[key] ?? Object.values(registryFields).flat().find(field => field.key === key)?.label ?? key }
export const stateLabels: Record<string, string> = { active: '활성', disabled: '비활성', suspended: '정지', withdrawn: '탈퇴', allowed: '허용', conditional: '조건부', unknown: '미확인', disallowed: '금지', pending: '대기', running: '실행 중', succeeded: '성공', failed: '실패', draft: '초안', registration: '참가 접수', finished: '종료', cancelled: '취소', completed: '종료' }
// Display-only Korean names for server codes. Unknown codes fall back to the raw code so nothing is hidden.
Object.assign(stateLabels, { idle: '대기 중', awaiting_first_tick: '첫 실행 대기', policy_blocked: '정책 차단', stopped: '중지', connecting: '연결 중', receiving: '수신 중', gap: '수신 공백', degraded: '부분 실패', scheduled: '예정', expired: '만료' })
export const optionLabels: Record<string, string> = {
  equity: '주식', crypto: '가상자산', commodity: '원자재', currency: '통화',
  perpetual: '무기한 선물', spot_token: '현물 토큰', unverified: '미검증', verified: '검증 완료',
  instrument_price: '상품 가격', stablecoin_cross: '스테이블코인 교차', krw_conversion: '원화 환산',
  daily: '일간', monthly: '월간', quarterly: '분기', annual: '연간', NA: '해당 없음', SA: '계절 조정', NSA: '계절 미조정',
  level: '수준값', percent_change: '변화율', difference: '차이', provider: '제공처 원자료', derived: '자체 계산', synthetic_replay: '합성 검증 데이터',
  month: '월', day: '일', hour: '시간', minute: '분', requests: '요청 수', request: '요청 수', weight: '가중치',
  threshold: '주의 기준 도달', exhausted: '한도 도달',
}
export function optionLabel(value: string) { return optionLabels[value] ?? stateLabels[value] ?? value }
export const workerLabels: Record<string, string> = {
  'spot-limit': '지정가 주문 체결', 'spot-exit': '조건 주문 감시', 'monthly-preparation': '월간 대회 준비', 'competition-start': '대회 자동 시작', 'competition-complete': '대회 자동 종료',
  'ingestion-jobs': '수집 요청 처리', 'fx-collection': '환율 수집', 'usd-fx-collection': '달러 환율 수집',
  'history-retention': '오래된 이력 정리', 'book-verification': '호가 검증', 'candle-collection': '캔들 수집',
  'session-close-recovery': '장 마감 기록 복구', 'kospi-closes': '코스피 종가 수집', 'kospi-mark': '코스피 기준가 수집',
}
export const pendingWorkLabels: Record<string, string> = {
  openLimitOrders: '일반매매 미체결 지정가', watchingOrders: '감시 중인 예약 주문', armedExitConditions: '일반매매 감시 중 조건 주문', triggeredExitConditions: '일반매매 발동된 조건 주문',
  pendingIngestionJobs: '대기 중 수집 요청', runningIngestionJobs: '실행 중 수집 요청',
}
export const auditActionLabels: Record<string, string> = {
  create: '등록', update: '수정', enable: '활성화', disable: '비활성화', rename: '이름 변경', publish: '공개', start: '시작', cancel: '취소', complete: '종료 처리',
  'create-monthly': '월간 대회 초안 생성', 'configure-spot': '일반매매 상품 등록', 'configure-monthly-lineup': '월간 고정 종목 등록', 'approve-monthly': '월간 대회 승인', 'configure-perpetual': '선물 상품 등록', install: '개인매매 상품 등록', settle: '펀딩 정산', seal: '펀딩 증거 구성 확정',
  'site-maintenance': '사이트 점검 변경', 'site-features': '공개 영역 변경',
  'chat-hold-message': '채팅 글 가리기', 'chat-restore-message': '채팅 글 다시 보이기', 'chat-delete-message': '채팅 글 삭제', 'chat-close-case': '채팅 신고 처리', 'chat-restrict-author': '채팅 정지', 'chat-lift-author': '채팅 정지 해제', 'chat-set-room': '채팅방 설정', 'chat-set-term': '채팅 금지어 변경', 'chat-save-bot': '채팅 봇 설정',
  'import-regular': '일반 펀딩 원자료 등록', 'import-special': '특별 펀딩 원자료 등록', announce: '배당 일정 등록', revise: '배당 일정 정정', 'close-funding': '펀딩 발동 청산', 'close-price': '가격 발동 청산', acknowledge: '알림 확인',
}
// Names of stored change-history values. The futures and funding ones only describe records made before futures were removed.
const auditFieldLabels: Record<string, string> = {
  id: '기록 ID', name: '이름', status: '상태', version: '버전', action: '작업', kind: '종류', origin: '데이터 구분', currency: '통화', revision: '정정 순번', items: '처리 내역',
  competitionId: '대회 ID', participantId: '참가자 ID', productRuleId: '상품 규칙 ID', startsAt: '시작 시각', endsAt: '종료 시각', timeZone: '시간대', initialCapital: '시작금',
  quantity: '수량', price: '가격', fee: '수수료', recordedAt: '저장 시각', policyId: '원천 정책', sourceKey: '원천 키', sourceEventId: '원천 이벤트 ID', sourceAt: '원천 시각', receivedAt: '수신 시각',
  rateType: '펀딩 종류', rate: '펀딩률', periodStart: '기간 시작', periodEnd: '기간 종료', settlementAt: '정산 시각', through: '정산 요청 종료 시각', settledThrough: '정산 완료 기준 시각', requestedThroughComplete: '요청 범위 완료',
  regularEvidenceId: '일반 펀딩 증거 ID', specialEvidenceId: '특별 펀딩 증거 ID', confirmationReference: '확인 근거', observations: '등록한 관측값', observationIds: '등록 증거 ID', knownAt: '당시 확인 시각', rateEvidenceId: '요율 증거 ID', priceEvidenceId: '가격 증거 ID', windowId: '공지 ID',
  marginId: '격리 증거금 ID', marginEventId: '증거금 이벤트 ID', marginBefore: '청산 전 증거금', balanceBefore: '정산 전 증거금', balanceAfter: '정산 후 증거금', equityAfter: '정산 후 평가액', appliedDelta: '실제 증거금 증감', payment: '계산 펀딩비', unpaidFunding: '미정산 펀딩',
  triggerId: '발동 근거 ID', closedAt: '청산 시각', pricePnl: '가격 손익', returnedAmount: '반환액', excessLoss: '증거금 초과 손실', liquidationRequired: '청산 필요', liquidationThreshold: '청산 기준액', operationStage: '처리 단계',
}
export function auditFieldLabel(key: string) { return auditFieldLabels[key] ?? fieldLabel(key) }
const optionKeys = new Set([...Object.values(registryFields).flat().filter(field => field.options).map(field => field.key), 'origin', 'kind', 'period', 'unit'])
// Translates a value only where the field holds a fixed code, so free text such as names is never rewritten.
export function fieldValue(key: string, value: unknown) { if ((key === 'publishAt' || key === 'until') && typeof value === 'string') return adminTime(value); return optionKeys.has(key) && typeof value === 'string' ? optionLabel(value) : value }
export function contestStatusLabel(status: string) { return status === 'running' ? '진행 중' : stateLabels[status] ?? status }
