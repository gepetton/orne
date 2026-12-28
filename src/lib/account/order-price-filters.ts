import Decimal from 'decimal.js'
const Exact = Decimal.clone({ precision: 80 })
export type OrderPriceFilters = { priceTick?: string | null; minNotional?: string | null; minQuantity?: string | null; marketMinQuantity?: string | null; marketMaxQuantity?: string | null }
// Called only after positive decimal input validation. The server remains authoritative.
export function limitPriceError(product: OrderPriceFilters, price: string, quantity: string, reducing: boolean, hasFee = true) {
  if (product.priceTick != null && !new Exact(price).mod(product.priceTick).isZero()) return `가격은 ${product.priceTick} 단위로 입력해 주세요.`
  if (!reducing && product.minNotional != null && new Exact(price).mul(quantity).lt(product.minNotional)) {
    return `최소 주문금액 ${product.minNotional} 이상으로 주문해 주세요.${hasFee ? ' 수수료는 포함하지 않아요.' : ''}`
  }
  return null
}
const orderPriceErrors = {
  ORDER_QUANTITY_STEP_MISMATCH: '상품의 수량 단위에 맞게 입력해 주세요.',
  ORDER_ABOVE_MAX_QUANTITY: '현재 주문방법의 최대 수량을 초과했어요.',
  ORDER_BELOW_MIN_QUANTITY: '현재 주문방법의 최소 수량보다 작아요.',
  ORDER_PRICE_TICK_MISMATCH: '상품의 가격 단위에 맞게 지정가를 입력해 주세요.',
  // Halted instruments refuse new orders; open orders can still be cancelled. No promise of reopening.
  MARKET_HALTED: '지금은 거래가 정지된 종목이에요. 걸어 둔 주문은 취소할 수 있어요.',
  ORDER_BELOW_MIN_NOTIONAL: '최소 주문금액보다 작아요. 주문 수량과 가격을 확인해 주세요.',
  // The server caps open limit orders at 100 per account (practice) or participant (Arena); 409, nothing taken.
  OPEN_ORDER_LIMIT_REACHED: '대기 중인 지정가 주문은 100개까지 걸 수 있어요. 기존 주문을 취소한 뒤 다시 주문해 주세요.',
  RESERVED_PRICE_ALREADY_REACHED: '이미 감시 가격에 닿았어요. 감시 가격을 다시 정해 주세요.',
  RESERVED_PRICE_UNAVAILABLE: '지금은 호가 차이가 커서 예약을 받을 수 없어요. 잠시 후 다시 시도해 주세요.',
  RESERVED_ORDERS_NOT_IN_COMPETITION: '이 대회에서는 예약 주문을 사용할 수 없어요.',
  RESERVED_ORDERS_CLOSED: '지금은 예약 주문을 새로 받지 않아요. 걸어 둔 예약은 취소할 수 있어요.',
}

/** The server counts both kinds together; reserved orders are named only where they can be placed. */
export const orderPriceMessages = (reservedOpen: boolean) => reservedOpen
  ? { ...orderPriceErrors, OPEN_ORDER_LIMIT_REACHED: '지정가와 예약 주문은 합쳐서 100개까지 걸 수 있어요. 기존 주문을 취소한 뒤 다시 주문해 주세요.' }
  : orderPriceErrors

type QuantityProduct = OrderPriceFilters & { quantityStep: string; maxQuantity: string }
/** Orders are in whole units, also where an older contest still states a smaller step. */
export const orderStep = (product: { quantityStep: string }) => Exact.max(1, product.quantityStep).toFixed()
export function quantityError(product: QuantityProduct, quantity: string, type: 'market' | 'limit', reducing: boolean) {
  const q = new Exact(quantity)
  const min = type === 'market' ? product.marketMinQuantity : product.minQuantity
  const max = type === 'market' ? product.marketMaxQuantity ?? product.maxQuantity : product.maxQuantity
  // A fraction only comes from selling the whole of a holding.
  const step = orderStep(product)
  if (!q.gt(0) || q.isInteger() && !q.mod(step).isZero()) return `수량은 ${step} 단위로 입력해 주세요.`
  if (q.gt(max)) return `${type === 'market' ? '시장가' : '지정가'} 최대 주문 수량 ${max} 이하로 입력해 주세요.`
  if (!reducing && min != null && q.lt(min)) return `${type === 'market' ? '시장가' : '지정가'} 최소 주문 수량 ${min} 이상으로 입력해 주세요.`
  return null
}
