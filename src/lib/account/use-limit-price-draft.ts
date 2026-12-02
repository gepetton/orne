import { useState } from 'react'
import Decimal from 'decimal.js'
import { marketBinding, marketPriceDecimals } from '../market/api'
import { useLiveQuote } from '../market/state'
import { personalAsset, type Product } from '../personal/api'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/
type OrderType = 'market' | 'limit'

export function useLimitPriceDraft(product: Pick<Product, 'id' | 'marketId' | 'currency' | 'priceTick'> | null) {
  const [type, setType] = useState<OrderType>('limit')
  const [draft, setDraft] = useState<{ productId: string; value: string } | null>(null)
  const assetId = product ? personalAsset(product)?.id ?? '' : ''
  const krwQuote = product?.currency === 'KRW' && marketBinding(assetId)?.currency === 'USD'
  const quote = useLiveQuote(assetId, krwQuote ? 'KRW' : undefined)
  function setPrice(value: string) {
    if (product) setDraft({ productId: product.id, value })
  }
  function selectOrderType(next: OrderType) {
    setType(next)
    if (next !== 'limit' || !product || quote.currency !== product.currency || quote.value === null || quote.domesticMarket?.lastDisplayOnly) return
    const value = new Money(quote.value)
    const inputPrice = product.priceTick
      ? value.toNearest(product.priceTick, Money.ROUND_HALF_UP).toFixed()
      : value.toFixed(marketPriceDecimals(assetId, product.currency))
    if (decimalInput.test(inputPrice) && new Money(inputPrice).gt(0)) setPrice(inputPrice)
  }
  return { type, selectOrderType, price: draft && draft.productId === product?.id ? draft.value : '', setPrice }
}
