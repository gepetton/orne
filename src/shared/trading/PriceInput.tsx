import { currencyLabel } from '../../lib/currency'

/** A price with its unit at the end, as the quantity has. Screen readers hear the unit with the name. */
export function PriceInput({ id, name = '주문 가격', currency, value, onChange, describedBy, invalid }: {
  id: string; name?: string; currency?: string | null; value: string; onChange: (value: string) => void; describedBy?: string; invalid?: boolean
}) {
  const unit = currencyLabel(currency)
  return <>
    <label className="terminal-quantity-label block" htmlFor={id}>{name}</label>
    <div className="terminal-quantity"><input id={id} inputMode="decimal" autoComplete="off" aria-label={unit ? `${name} (${unit})` : name} aria-invalid={invalid} aria-describedby={describedBy} value={value} onChange={event => onChange(event.target.value)} />{unit && <span aria-hidden="true">{unit}</span>}</div>
  </>
}
