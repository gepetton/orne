import Decimal from 'decimal.js'
const Exact = Decimal.clone({ precision: 80 })
export type ProductKind = 'spot' | 'perpetual'
export type ProductInput = Record<string, string | number>
export type Competition = { id: string; name: string; status: string; startsAt: string; endsAt: string; timeZone: string; initialCapital: string | null; version: number }
export type ProductField = { key: string; label: string; options?: string[] } & ({ kind: 'integer'; min: number; max: number } | { kind?: 'decimal'; min?: never; max?: never })
export const productFields: ProductField[] = [
  { key: 'code', label: '상품 코드' },
  { key: 'currencyScale', label: '통화 소수 자릿수', kind: 'integer', min: 0, max: 18 },
  { key: 'quantityStep', label: '최소 수량 단위', kind: 'decimal' },
  { key: 'minQuantity', label: '지정가 최소 수량', kind: 'decimal' },
  { key: 'marketMinQuantity', label: '시장가 최소 수량', kind: 'decimal' },
  { key: 'marketMaxQuantity', label: '시장가 최대 수량', kind: 'decimal' },
  { key: 'priceTick', label: '가격 단위', kind: 'decimal' },
  { key: 'minNotional', label: '최소 주문금액 (거래 통화)', kind: 'decimal' },
  { key: 'maxQuantity', label: '주문 최대 수량', kind: 'decimal' },
  { key: 'executionFeeRate', label: '거래 수수료율', kind: 'decimal' },
  { key: 'maxQuoteAgeSeconds', label: '호가 유효 시간 (초)', kind: 'integer', min: 1, max: 300 },
]
export const perpetualFields: ProductField[] = [
  { key: 'executionCode', label: '선물 체결 규칙 코드' },
  { key: 'maxLeverage', label: '최대 레버리지', kind: 'integer', min: 1, max: 3 },
  { key: 'maintenanceMarginRate', label: '유지 증거금률', kind: 'decimal' },
  { key: 'liquidationFeeRate', label: '청산 수수료율 (종료 수수료 포함)', kind: 'decimal' },
  { key: 'fundingPolicyId', label: '펀딩 원천 정책 ID' },
  { key: 'fundingSourceKey', label: '펀딩 원천 키' },
  { key: 'fundingOrigin', label: '펀딩 데이터 구분', options: ['provider', 'synthetic_replay'] },
]
export const productLabels: Record<string, string> = Object.fromEntries([
  ...productFields, ...perpetualFields,
  { key: 'assetId', label: '자산 ID' }, { key: 'marketId', label: '시장 ID' }, { key: 'currency', label: '거래 통화' },
].map(f => [f.key, f.label]))
export function fieldsFor(kind: ProductKind) { return kind === 'perpetual' ? [...productFields, ...perpetualFields] : productFields }
export function productInput(kind: ProductKind, values: Record<string, string>, binding: { assetId: string; marketId: string; currency: string }): ProductInput {
  const result: ProductInput = { assetId: binding.assetId, marketId: binding.marketId, currency: binding.currency }
  for (const field of fieldsFor(kind)) {
    const value = values[field.key]?.trim() ?? ''
    if (!value) throw new Error(`${field.label}을(를) 입력하세요.`)
    if (field.kind === 'integer') {
      const number = Number(value)
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < field.min || number > field.max) throw new Error(`${field.label}: ${field.min}~${field.max}의 정수를 입력하세요.`)
      result[field.key] = number
    } else {
      if (field.kind === 'decimal' && !/^[0-9]{1,30}(\.[0-9]{1,18})?$/.test(value)) throw new Error(`${field.label}: 소수점 이하 최대 18자리로 입력하세요.`)
      if (field.options && !field.options.includes(value)) throw new Error(`${field.label}을(를) 선택하세요.`)
      if (value.length > 200) throw new Error(`${field.label}이(가) 너무 깁니다.`)
      result[field.key] = value
    }
  }
  for (const key of kind === 'spot' ? ['code'] : ['code', 'executionCode']) if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(String(result[key]))) throw new Error(`${productLabels[key]}: 영문·숫자와 . _ : - 를 사용해 80자 이내로 입력하세요.`)
  const decimal = (key: string) => {
    const input = result[key]
    if (input === undefined) throw new Error(`${productLabels[key] ?? key}을(를) 입력하세요.`)
    return new Exact(input)
  }
  const step = decimal('quantityStep'), max = decimal('maxQuantity'), fee = decimal('executionFeeRate')
  if (!step.gt(0) || !max.gt(0) || step.gte('1e30') || max.gte('1e30')) throw new Error('수량은 0보다 크고 10³⁰보다 작아야 합니다.')
  if (!max.mod(step).isZero()) throw new Error('주문 최대 수량은 최소 수량 단위의 배수여야 합니다.')
  const min = decimal('minQuantity'), marketMin = decimal('marketMinQuantity'), marketMax = decimal('marketMaxQuantity')
  if (!min.gt(0) || min.gt(max) || marketMin.lt(min) || marketMin.gt(marketMax) || marketMax.gt(max)
    || !min.mod(step).isZero() || !marketMin.mod(step).isZero() || !marketMax.mod(step).isZero()) throw new Error('최소·최대 수량은 수량 단위의 배수여야 하며, 시장가 범위는 공통 수량 범위 안에 있어야 합니다.')
  if (!decimal('priceTick').gt(0) || decimal('priceTick').gte('1e30') || decimal('minNotional').gte('1e30')) throw new Error('가격 단위는 0보다 크고, 가격 단위·최소 주문금액은 10³⁰보다 작아야 합니다.')
  if (fee.gte(1)) throw new Error('거래 수수료율은 0 이상 1 미만이어야 합니다.')
  if (kind === 'perpetual') {
    const margin = decimal('maintenanceMarginRate'), liquidation = decimal('liquidationFeeRate')
    if (!margin.gt(0) || margin.plus(liquidation).times(decimal('maxLeverage')).gte(1)) throw new Error('(유지 증거금률 + 청산 수수료율) × 최대 레버리지는 1보다 작아야 합니다.')
  }
  return result
}
export function validateBatch(products: ProductInput[], kind: ProductKind) {
  if (!products.length || products.length > 100) throw new Error('한 번에 1~100개 상품을 등록할 수 있습니다.')
  for (const key of kind === 'spot' ? ['code'] : ['code', 'executionCode']) if (new Set(products.map(p => p[key])).size !== products.length) throw new Error(`${productLabels[key]}이(가) 중복됩니다.`)
  const scales = new Map<string, number>()
  for (const p of products) {
    const prior = scales.get(String(p.currency))
    if (prior !== undefined && prior !== p.currencyScale) throw new Error('같은 통화의 소수 자릿수는 동일해야 합니다.')
    scales.set(String(p.currency), Number(p.currencyScale))
  }
}
