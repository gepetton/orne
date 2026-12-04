import Decimal from 'decimal.js'
import type { Product } from '../../lib/personal/api'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
type OrderType = 'market' | 'limit'

export function OrderQuantityShortcuts({ product, type, quantity, setQuantity, available }: {
  product: Pick<Product, 'maxQuantity' | 'marketMaxQuantity' | 'quantityStep'>
  type: OrderType
  quantity: string
  setQuantity: (value: string) => void
  available?: string
}) {
  const current = quantity === '' || decimalInput.test(quantity) ? new Money(quantity || '0') : null
  const ceiling = Money.min(product.maxQuantity, type === 'market' ? product.marketMaxQuantity ?? product.maxQuantity : product.maxQuantity, available ?? product.maxQuantity)
  return <div className="terminal-presets gap-1.5" role="group" aria-label="수량 빠르게 추가">
    {[1, 3, 5, 10].map(increment => {
      const next = current?.plus(increment)
      const canAdd = next && next.lte(ceiling) && next.mod(product.quantityStep).isZero() && decimalInput.test(next.toFixed())
      return <button key={increment} type="button" disabled={!canAdd} aria-label={`+${increment} 수량 더하기`}
        onClick={() => { if (canAdd) setQuantity(next.toFixed()) }}>+{increment}</button>
    })}
  </div>
}
