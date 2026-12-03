import Decimal from 'decimal.js'
export type FinanceResultKind = 'evidence' | 'seal' | 'settlement' | 'liquidation' | 'dividend'
export type FundingBinding = { ruleId: string; competitionId: string; source: { policyId: string; sourceKey: string; origin: string }; kind: string; currency: string }
export type Evidence = { id: string; sourceEventId: string; rate: string; periodStart: string | null; periodEnd: string | null; settlementAt: string; sourceAt: string; receivedAt: string; recordedAt: string; inventoryDeclared: boolean; confirmationReference: string | null }
export type EvidencePage = { binding: FundingBinding; items: Evidence[]; nextCursor: string | null }
export const financeLabels: Record<string, string> = {
  competitionId: '대회 ID', productRuleId: '상품 규칙 ID', policyId: '원천 정책', sourceKey: '원천 키', origin: '데이터 구분',
  sourceEventId: '원천 이벤트 ID', rateType: '펀딩 종류', rate: '펀딩률', periodStart: '기간 시작', periodEnd: '기간 종료', settlementAt: '정산 시각', sourceAt: '원천 시각', receivedAt: '수신 시각',
  regularEvidenceId: '일반 펀딩 증거 ID', specialEvidenceId: '특별 펀딩 증거 ID (null = 없음 확정)', confirmationReference: '확인 근거',
  marginId: '격리 증거금 ID', through: '정산 요청 종료 시각', revision: '정정 순번', status: '공지 상태', observations: '등록할 관측값',
  id: '기록 ID', participantId: '참가자 ID', currency: '통화', kind: '처리 종류', triggerId: '발동 근거 ID', closedAt: '청산 시각', quantity: '수량', price: '체결 가격', pricePnl: '가격 손익', unpaidFunding: '미정산 펀딩', fee: '청산 수수료', marginBefore: '청산 전 증거금', returnedAmount: '반환액', excessLoss: '증거금 초과 손실',
  settledThrough: '정산 완료 기준 시각', requestedThroughComplete: '요청 범위 완료', liquidationRequired: '청산 필요', items: '영수증', observationIds: '등록 증거 ID', operationStage: '처리 단계',
  knownAt: '당시 확인 시각', rateEvidenceId: '요율 증거 ID', priceEvidenceId: '가격 증거 ID', payment: '계산 펀딩비', appliedDelta: '실제 증거금 증감', balanceBefore: '정산 전 증거금', balanceAfter: '정산 후 증거금', equityAfter: '정산 후 평가액', liquidationThreshold: '청산 기준액', marginEventId: '증거금 이벤트 ID', recordedAt: '저장 시각', windowId: '공지 ID',
}
export function uuidInput(value: string, label: string) {
  const v = value.trim()
  if (!/^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(v)) throw new Error(`${label}: UUID를 입력하세요.`)
  return v
}
export function textInput(value: string, label: string) {
  const v = value.trim()
  if (!v || v.length > 200 || Array.from(v).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) throw new Error(`${label}: 1~200자 텍스트를 입력하세요.`)
  return v
}
export function instantInput(value: string, label: string) {
  const v = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v) || !Number.isFinite(Date.parse(v))) throw new Error(`${label}: 시간대가 포함된 ISO 시각을 입력하세요. 소수 초는 최대 6자리입니다.`)
  return v
}
function micros(v: string) {
  const fraction = v.match(/\.(\d+)/)?.[1] ?? ''
  return BigInt(Date.parse(v.replace(/\.\d+/, ''))) * 1000n + BigInt(fraction.padEnd(6, '0'))
}
export function observationInput(values: Record<string, string>, type: 'Regular' | 'Special') {
  const timestamp = (key: string) => instantInput(values[key] ?? '', financeLabels[key] ?? key)
  const sourceAt = timestamp('sourceAt'), receivedAt = timestamp('receivedAt')
  const rate = (values.rate ?? '').trim()
  if (!/^-?[0-9]{1,30}(\.[0-9]{1,18})?$/.test(rate) || new Decimal(rate).abs().gte(1)) throw new Error('펀딩률은 -1 초과 1 미만, 소수점 이하 최대 18자리로 입력하세요.')
  if (micros(receivedAt) < micros(sourceAt)) throw new Error('수신 시각은 원천 시각보다 빠를 수 없습니다.')
  const data = { sourceEventId: textInput(values.sourceEventId ?? '', '원천 이벤트 ID'), rateType: type, rate, sourceAt, receivedAt }
  if (type === 'Special') return { ...data, settlementAt: timestamp('settlementAt') }
  const periodStart = timestamp('periodStart'), periodEnd = timestamp('periodEnd')
  if (micros(periodEnd) <= micros(periodStart)) throw new Error('기간 종료는 시작보다 늦어야 합니다.')
  return { ...data, periodStart, periodEnd }
}
