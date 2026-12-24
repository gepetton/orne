import { useState } from 'react'
import Decimal from 'decimal.js'
import { marketBinding, marketPriceDecimals } from '../market/api'
import { useLiveQuote } from '../market/state'
import { personalAsset, type Product } from '../personal/api'
import { orderReferencePrice } from '../trading/order-reference'
import { reservedDirection, reservedOrderError, type OrderMethod } from '../trading/reserved-order'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/

/** `reservedOpen` allows the third method. A reserved order is a limit order that first watches a price, so `type` stays `limit`. */
export function useLimitPriceDraft(product: Pick<Product, 'id' | 'marketId' | 'currency' | 'priceTick'> | null, reservedOpen = false) {
  const [selected, setMethod] = useState<OrderMethod>('limit')
  const method = selected === 'reserved' && !reservedOpen ? 'limit' : selected
  const [draft, setDraft] = useState<{ productId: string; value: string } | null>(null)
  const [watchDraft, setWatchDraft] = useState<{ productId: string; value: string } | null>(null)
  const assetId = product ? personalAsset(product)?.id ?? '' : ''
  const krwQuote = product?.currency === 'KRW' && marketBinding(assetId)?.currency === 'USD'
  const quote = useLiveQuote(assetId, krwQuote ? 'KRW' : undefined)
  function setPrice(value: string) {
    if (product) setDraft({ productId: product.id, value })
  }
  function setWatchPrice(value: string) {
    if (product) setWatchDraft({ productId: product.id, value })
  }
  function selectOrderMethod(next: OrderMethod) {
    setMethod(next)
    if (next !== 'limit' || !product || quote.currency !== product.currency || quote.value === null || quote.lastValue || quote.domesticMarket?.lastDisplayOnly) return
    const value = new Money(quote.value)
    const inputPrice = product.priceTick
      ? value.toNearest(product.priceTick, Money.ROUND_HALF_UP).toFixed()
      : value.toFixed(marketPriceDecimals(assetId, product.currency))
    if (decimalInput.test(inputPrice) && new Money(inputPrice).gt(0)) setPrice(inputPrice)
  }
  const price = draft && draft.productId === product?.id ? draft.value : ''
  const watchPrice = watchDraft && watchDraft.productId === product?.id ? watchDraft.value : ''
  // Only the price orders fill on decides, never the one on screen. The quote is Binance's, so other markets have none.
  const referencePrice = product?.marketId.startsWith('binance-') ? orderReferencePrice(quote, product.currency) : null
  const watchDirection = method === 'reserved' && !reservedOrderError({ side: 'buy', watchPrice, orderPrice: price, referencePrice, priceTick: product?.priceTick })
    ? reservedDirection(watchPrice, referencePrice) : null
  return { method, type: method === 'market' ? 'market' as const : 'limit' as const, selectOrderMethod, price, setPrice, watchPrice, setWatchPrice, referencePrice, watchDirection }
}
