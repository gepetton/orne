import { useId, type ReactNode } from 'react'
import { reservedOrderError, reservedOrderNotice, type OrderMethod } from '../../lib/trading/reserved-order'
import type { TicketHistory } from './OrderHistoryPanel'
import { PriceInput } from './PriceInput'
import './reserved-order.css'

const methodLabels: Record<OrderMethod, string> = { market: '시장가', limit: '지정가', reserved: '예약' }

/** Over the orders, either direction leads back to the form with its last method. */
export function OrderSides({ side, onChange, sellOnly = false, disabled = false, history }: {
  side: 'buy' | 'sell'; onChange: (side: 'buy' | 'sell') => void; sellOnly?: boolean; disabled?: boolean; history?: TicketHistory
}) {
  return <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(value =>
    <button key={value} type="button" data-side={value} disabled={sellOnly && value === 'buy' || disabled && !history?.open} aria-pressed={side === value} onClick={() => {
      history?.setOpen(false)
      if (!disabled) onChange(value)
    }}>{value === 'buy' ? '매수' : '매도'}</button>)}</div>
}

/** `reserved` is off where reserved orders are not open yet, such as an Arena contest before February 2027. */
export function OrderMethodTabs({ value, onChange, reserved = true, disabled = false, history }: {
  value: OrderMethod; onChange: (value: OrderMethod) => void; reserved?: boolean
  /** The form takes no change now. Over the orders the methods still lead back to it. */
  disabled?: boolean; history?: TicketHistory
}) {
  const methods: OrderMethod[] = reserved ? ['market', 'limit', 'reserved'] : ['market', 'limit']
  return <div className="terminal-order-method" role="group" aria-label="주문방법">
    {methods.map(method => <button key={method} type="button" disabled={disabled && !history?.open} aria-pressed={!history?.open && value === method} onClick={() => {
      history?.setOpen(false)
      // Choosing a method again fills in the current price; coming back to it must keep the one typed.
      if (!disabled && !(history?.open && method === value)) onChange(method)
    }}>{methodLabels[method]}</button>)}
    {history && <button type="button" aria-pressed={history.open} onClick={() => history.setOpen(true)}>내역</button>}
  </div>
}

type ReservedOrderFieldsProps = {
  side: 'buy' | 'sell'
  currency: string; priceTick?: string | null
  /** The price orders fill on; direction and refusal follow it. */
  referencePrice?: string | null
  watchPrice: string; setWatchPrice: (value: string) => void
  /** Still the price filled in, which nothing can wait for: the order button is off and nothing is said. */
  watchUntouched: boolean
  orderPrice: string; setOrderPrice: (value: string) => void
  /** The ticket's own quantity (or amount) input, the same one a limit order uses. */
  children: ReactNode
}

export function ReservedOrderFields({ side, currency, priceTick, referencePrice, watchPrice, setWatchPrice, watchUntouched, orderPrice, setOrderPrice, children }: ReservedOrderFieldsProps) {
  const id = useId()
  const input = { side, watchPrice, orderPrice, referencePrice, priceTick }
  const error = watchUntouched ? null : reservedOrderError(input)
  const notice = watchUntouched || error ? null : reservedOrderNotice(input)
  return <>
    <div className="reserved-prices">
      <div><PriceInput id={`${id}-watch`} name="감시 가격" currency={currency} value={watchPrice} onChange={setWatchPrice} describedBy={`${id}-message`} invalid={!!error} /></div>
      <div><PriceInput id={`${id}-order`} currency={currency} value={orderPrice} onChange={setOrderPrice} describedBy={`${id}-message`} /></div>
    </div>
    <div id={`${id}-message`} className="reserved-message" aria-live="polite">{error ? <p data-tone="error">{error}</p> : notice && <p data-tone="notice">{notice}</p>}</div>
    {children}
  </>
}
