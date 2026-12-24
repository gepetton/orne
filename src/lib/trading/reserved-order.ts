import Decimal from 'decimal.js'

/** A reserved order: once the watched price is reached, a limit order goes out at the order price. */
export type OrderMethod = 'market' | 'limit' | 'reserved'
/** Sent with the request: the server refuses a price already reached instead of guessing the direction. */
export type ReservedDirection = 'at_or_above' | 'at_or_below'

const Exact = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
const positive = (value?: string | null): value is string => value != null && decimalInput.test(value) && new Exact(value).gt(0)

/** `referencePrice` is the price the server watches, not the display price of a Korean stock. */
export function reservedDirection(watchPrice: string, referencePrice?: string | null): ReservedDirection | null {
  if (!positive(watchPrice) || !positive(referencePrice)) return null
  const order = new Exact(watchPrice).cmp(referencePrice)
  return order > 0 ? 'at_or_above' : order < 0 ? 'at_or_below' : null
}

export const reservedConditionText = (direction: ReservedDirection, watchPrice: string) =>
  `${watchPrice} ${direction === 'at_or_above' ? '이상이' : '이하가'} 되면`

/** The two fields a reserved order adds to a limit order; the server takes both or neither. */
export type ReservedRequest = { watchPrice?: string; watchDirection?: ReservedDirection }
/** What the server adds to a limit order that was reserved. Once triggered it is a limit order like any other. */
export type Reserved = { watchPrice: string; watchDirection: ReservedDirection; triggeredAt: string | null; triggerPrice: string | null }

type ReservedInput = {
  side: 'buy' | 'sell'; watchPrice: string; orderPrice: string
  referencePrice?: string | null; priceTick?: string | null
}

/** Stops the order. Unfinished input returns null; the submit button stays disabled by `reservedDirection`. */
export function reservedOrderError({ watchPrice, referencePrice, priceTick }: ReservedInput) {
  if (!positive(watchPrice)) return null
  if (!positive(referencePrice)) return '지금 가격을 확인하지 못해 예약할 수 없어요.'
  if (priceTick != null && !new Exact(watchPrice).mod(priceTick).isZero()) return `감시 가격은 ${priceTick} 단위로 입력해 주세요.`
  if (new Exact(watchPrice).eq(referencePrice)) return '감시 가격이 지금 가격과 같아요. 다른 가격을 입력해 주세요.'
  return null
}

/** Only tells: the order can still be placed and waits like any other limit order. */
export function reservedOrderNotice({ side, watchPrice, orderPrice }: ReservedInput) {
  if (!positive(watchPrice) || !positive(orderPrice)) return null
  const order = new Exact(orderPrice).cmp(watchPrice)
  if (side === 'buy' && order < 0) return '주문 가격이 감시 가격보다 낮아 체결되지 않을 수 있어요.'
  if (side === 'sell' && order > 0) return '주문 가격이 감시 가격보다 높아 체결되지 않을 수 있어요.'
  return null
}
