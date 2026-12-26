import Decimal from 'decimal.js'
import type { Product } from '../../lib/personal/api'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
type OrderType = 'market' | 'limit'

export function OrderQuantityShortcuts({ product, type, quantity, setQuantity, available }: {
  product: Pick<Product, 'maxQuantity' | 'marketMaxQuantity'>
  type: OrderType
  quantity: string
  setQuantity: (value: string) => void
  available?: string
}) {
  const current = quantity === '' || decimalInput.test(quantity) ? new Money(quantity || '0') : null
  const most = type === 'market' ? product.marketMaxQuantity ?? product.maxQuantity : product.maxQuantity
  const ceiling = Money.min(product.maxQuantity, most, available ?? product.maxQuantity)
  const less = current?.isInteger() && current.gt(1) ? current.minus(1) : null
  // Whole units cannot reach the end of a holding with a fraction, so that one is sold in one go.
  const all = available === undefined || new Money(available).isInteger() ? null : new Money(available)
  return <div className="terminal-presets gap-1.5" role="group" aria-label="수량 빠르게 바꾸기">
    <button type="button" disabled={!less} aria-label="-1 수량 빼기" onClick={() => { if (less) setQuantity(less.toFixed()) }}>-1</button>
    {[1, 3, 5, 10].map(increment => {
      const next = current?.plus(increment)
      const canAdd = next && next.lte(ceiling) && next.isInteger() && decimalInput.test(next.toFixed())
      return <button key={increment} type="button" disabled={!canAdd} aria-label={`+${increment} 수량 더하기`}
        onClick={() => { if (canAdd) setQuantity(next.toFixed()) }}>+{increment}</button>
    })}
    {all && <button type="button" disabled={!all.gt(0) || all.gt(ceiling)} onClick={() => setQuantity(all.toFixed())}>전량</button>}
  </div>
}
