import { useId, type ReactNode } from 'react'
import { currencyLabel, unitPriceLabel } from '../../lib/currency'
import { reservedOrderError, reservedOrderNotice, type OrderMethod } from '../../lib/trading/reserved-order'
import './reserved-order.css'

const methodLabels: Record<OrderMethod, string> = { market: '시장가', limit: '지정가', reserved: '예약' }

/** `reserved` is off where reserved orders are not open yet, such as an Arena contest before February 2027. */
export function OrderMethodTabs({ value, onChange, reserved = true }: { value: OrderMethod; onChange: (value: OrderMethod) => void; reserved?: boolean }) {
  const methods: OrderMethod[] = reserved ? ['market', 'limit', 'reserved'] : ['market', 'limit']
  return <div className="terminal-order-method" role="group" aria-label="주문방법">
    {methods.map(method => <button key={method} type="button" aria-pressed={value === method} onClick={() => onChange(method)}>{methodLabels[method]}</button>)}
  </div>
}

type ReservedOrderFieldsProps = {
  side: 'buy' | 'sell'
  currency: string; priceTick?: string | null; instrumentId?: string
  /** The price orders fill on; direction and refusal follow it. */
  referencePrice?: string | null
  watchPrice: string; setWatchPrice: (value: string) => void
  orderPrice: string; setOrderPrice: (value: string) => void
  /** The ticket's own quantity (or amount) input, the same one a limit order uses. */
  children: ReactNode
}

export function ReservedOrderFields({ side, currency, priceTick, instrumentId, referencePrice, watchPrice, setWatchPrice, orderPrice, setOrderPrice, children }: ReservedOrderFieldsProps) {
  const id = useId()
  const input = { side, watchPrice, orderPrice, referencePrice, priceTick }
  const price = (value: string) => unitPriceLabel(value, currency, priceTick, instrumentId)
  const error = reservedOrderError(input)
  const notice = error ? null : reservedOrderNotice(input)
  return <>
    <p className="reserved-current">지금 {referencePrice ? price(referencePrice) : '—'}</p>
    <div className="reserved-prices">
      <div><label className="terminal-quantity-label block" htmlFor={`${id}-watch`}>감시 가격 ({currencyLabel(currency)})</label>
        <div className="terminal-quantity"><input id={`${id}-watch`} inputMode="decimal" autoComplete="off" aria-invalid={!!error} aria-describedby={`${id}-message`} value={watchPrice} onChange={event => setWatchPrice(event.target.value)} /></div></div>
      <div><label className="terminal-quantity-label block" htmlFor={`${id}-order`}>주문 가격 ({currencyLabel(currency)})</label>
        <div className="terminal-quantity"><input id={`${id}-order`} inputMode="decimal" autoComplete="off" aria-describedby={`${id}-message`} value={orderPrice} onChange={event => setOrderPrice(event.target.value)} /></div></div>
    </div>
    <div id={`${id}-message`} className="reserved-message" aria-live="polite">{error ? <p data-tone="error">{error}</p> : notice && <p data-tone="notice">{notice}</p>}</div>
    {children}
  </>
}
