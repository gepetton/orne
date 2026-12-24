import { reservedConditionText, type Reserved } from '../../lib/trading/reserved-order'
import { unitPriceLabel } from '../../lib/currency'

/** What a reserved order still waits for. After it goes out the row reads like any limit order. */
export function ReservedCondition({ status, reserved, currency, priceTick, instrumentId }: { status: string; reserved?: Reserved | null; currency: string; priceTick?: string | null; instrumentId?: string }) {
  if (status !== 'watching' || !reserved) return null
  return <small title={reserved.watchPrice}>{reservedConditionText(reserved.watchDirection, unitPriceLabel(reserved.watchPrice, currency, priceTick, instrumentId))} 주문</small>
}
