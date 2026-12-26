import { typedQuantity } from '../../lib/trading/whole-quantity'

export function QuantityInput({ id, value, onChange, unit, describedBy }: {
  id: string; value: string; onChange: (value: string) => void; unit: string; describedBy?: string
}) {
  return <>
    <label className="terminal-quantity-label block" htmlFor={id}>수량</label>
    <div className="terminal-quantity"><input id={id} inputMode="numeric" autoComplete="off" aria-describedby={describedBy} value={value} onChange={event => onChange(typedQuantity(value, event.target.value))} /><span>{unit}</span></div>
  </>
}
