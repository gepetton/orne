import type { ReactNode } from 'react'
import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'
import { CompactAmount } from './HoldingAmount'
import './mobile-order-flow.css'
import './trading-activity.css'

type Amount = string | null | undefined
/** Everything a holding shows in money. Practice and Arena fill it in and share every column and line below. */
export type HoldingAmounts = { currency: string; price: Amount; priceTick?: string | null; proceeds: Amount; krw: Amount; pnl: Amount; percent: Amount }

/** How much is held, under the name. Without a reservation everything held can be sold, so the quantity alone says it. */
export function HoldingQuantity({ position: p, unit, step, sellOnly }: {
  position: { quantity: string; reservedQuantity: string; availableQuantity: string }; unit: string; step: string | null; sellOnly: boolean
}) {
  return <><CompactAmount value={p.quantity} unit={unit} quantityStep={step} />
    {Number(p.reservedQuantity) > 0 && <> · 예약 <CompactAmount value={p.reservedQuantity} unit={unit} quantityStep={step} /> · 매도 가능 <CompactAmount value={p.availableQuantity} unit={unit} quantityStep={step} /></>}
    {sellOnly && ' (매도 전용)'}</>
}
export function HoldingEmpty({ children }: { children: ReactNode }) {
  return <div className="activity-empty flex-col"><strong>보유 종목이 없습니다.</strong><p>{children}</p></div>
}
/** The value side of a phone holding: the value on top, then the profit. */
export function MobileHoldingValue({ currency, proceeds, krw, pnl, percent }: HoldingAmounts) {
  const inWon = currency === 'USD' && krw != null
  return <span className="mobile-holding-value"><strong><CompactAmount value={inWon ? krw : proceeds} unit={inWon ? 'KRW' : currency} showRawValue={false} /></strong>
    {inWon && proceeds != null && <small><CompactAmount value={proceeds} unit="USD" showRawValue={false} /></small>}<small>
      <CompactAmount value={pnl} unit={currency} profit showRawValue={false} />
      {percent != null && <> (<CompactAmount value={percent} unit="%" showRawValue={false} />)</>}
    </small></span>
}
export function MobileHoldingPrice({ currency, price, priceTick = null }: HoldingAmounts) {
  return <small>현재가 <CompactAmount value={price} unit={currency} priceTick={priceTick} showRawValue={false} /></small>
}
/** A phone holding: what it is, how much and its price on the left, `value` on the right. */
export function MobileHolding({ icon, name, label, details, price, notes, value, onOpen }: {
  icon: string; name: string; label: string; details: ReactNode; price: ReactNode; notes?: ReactNode; value: ReactNode; onOpen?: () => void
}) {
  const content = <>
    <HomeAssetIcon symbol={icon} size={36} />
    <span className="mobile-holding-name min-w-0"><strong>{name}</strong><small>{details}</small>{price}{notes}</span>
    {value}
  </>
  return <li>{onOpen
    ? <button type="button" className="mobile-holding" aria-label={label} onClick={onOpen}>{content}</button>
    : <div className="mobile-holding">{content}</div>}</li>
}
