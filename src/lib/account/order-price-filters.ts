import { currencyLabel } from '../currency'
import Decimal from 'decimal.js'
const Exact = Decimal.clone({ precision: 80 })
export type OrderPriceFilters = { priceTick?: string | null; minNotional?: string | null; minQuantity?: string | null; marketMinQuantity?: string | null; marketMaxQuantity?: string | null }
// Called only after positive decimal input validation. The server remains authoritative.
export function limitPriceError(product: OrderPriceFilters, price: string, quantity: string, reducing: boolean, hasFee = true) {
  if (product.priceTick != null && !new Exact(price).mod(product.priceTick).isZero()) return `가격은 ${product.priceTick} 단위로 입력해 주세요.`
  if (!reducing && product.minNotional != null && new Exact(price).mul(quantity).lt(product.minNotional)) {
    return `최소 주문금액은 ${product.minNotional}입니다.${hasFee ? ' 수수료는 포함하지 않습니다.' : ''}`
  }
  return null
}
export function priceFilterHelp(product: OrderPriceFilters, currency: string) {
  return product.priceTick == null ? '가격 단위·최소 주문금액 미설정' : `가격 단위 ${product.priceTick} · 최소 주문금액 ${product.minNotional} ${currencyLabel(currency)} (보유분 매도·포지션 축소 제외)`
}
export const orderPriceErrors = {
  ORDER_QUANTITY_STEP_MISMATCH: '상품의 수량 단위에 맞게 입력해 주세요.',
  ORDER_ABOVE_MAX_QUANTITY: '현재 주문방법의 최대 수량을 초과했습니다.',
  ORDER_BELOW_MIN_QUANTITY: '현재 주문방법의 최소 수량보다 작습니다.', 
  ORDER_PRICE_TICK_MISMATCH: '상품의 가격 단위에 맞게 지정가를 입력해 주세요.',
  ORDER_BELOW_MIN_NOTIONAL: '최소 주문금액보다 작습니다. 주문 수량 또는 금액을 확인해 주세요.',
}

type QuantityProduct = OrderPriceFilters & { quantityStep: string; maxQuantity: string }
export function quantityError(product: QuantityProduct, quantity: string, type: 'market' | 'limit', reducing: boolean) {
  const q = new Exact(quantity)
  const min = type === 'market' ? product.marketMinQuantity : product.minQuantity
  const max = type === 'market' ? product.marketMaxQuantity ?? product.maxQuantity : product.maxQuantity
  if (!q.gt(0) || !q.mod(product.quantityStep).isZero()) return `수량은 ${product.quantityStep} 단위로 입력해 주세요.`
  if (q.gt(max)) return `${type === 'market' ? '시장가' : '지정가'} 최대 주문 수량은 ${max}입니다.`
  if (!reducing && min != null && q.lt(min)) return `${type === 'market' ? '시장가' : '지정가'} 최소 주문 수량은 ${min}입니다.`
  return null
}
export function quantityHelp(product: QuantityProduct, type: 'market' | 'limit') {
  const min = type === 'market' ? product.marketMinQuantity : product.minQuantity
  const max = type === 'market' ? product.marketMaxQuantity ?? product.maxQuantity : product.maxQuantity
  return `수량 단위 ${product.quantityStep}${min == null ? '' : ` · 최소 ${min}`} · 최대 ${max}`
}
