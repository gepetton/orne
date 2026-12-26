import { useCallback, useState } from 'react'
import Decimal from 'decimal.js'
import { marketBinding, marketPriceDecimals } from '../market/api'
import { useLiveQuote } from '../market/state'
import { personalAsset, type Product } from '../personal/api'
import { orderReferencePrice } from '../trading/order-reference'
import { reservedDirection, reservedOrderError, type OrderMethod } from '../trading/reserved-order'

const Money = Decimal.clone({ precision: 120 })
const decimalInput = /^\d{1,30}(\.\d{1,18})?$/

/** What a reserved order would send. `null` waits for the first price; `start` is the watched price filled in for the member. */
type ReservedDraft = { productId: string; watch: string | null; order: string | null; start: string | null }

/** `reservedOpen` allows the third method. A reserved order is a limit order that first watches a price, so `type` stays `limit`. */
export function useLimitPriceDraft(product: Pick<Product, 'id' | 'marketId' | 'currency' | 'priceTick'> | null, reservedOpen = false, initial: OrderMethod = 'limit') {
  const [selected, setMethod] = useState(initial)
  const method = selected === 'reserved' && !reservedOpen ? 'limit' : selected
  const [draft, setDraft] = useState<{ productId: string; value: string } | null>(null)
  const [reservedDraft, setReservedDraft] = useState<ReservedDraft | null>(null)
  const assetId = product ? personalAsset(product)?.id ?? '' : ''
  const krwQuote = product?.currency === 'KRW' && marketBinding(assetId)?.currency === 'USD'
  const quote = useLiveQuote(assetId, krwQuote ? 'KRW' : undefined)
  // Only the price orders fill on decides, never the one on screen. The quote is Binance's, so other markets have none.
  const referencePrice = product?.marketId.startsWith('binance-') ? orderReferencePrice(quote, product.currency) : null
  /** A quote as it goes into a price field, on the price step of the product. */
  function inputPrice(value: string) {
    if (!product) return null
    const exact = new Money(value)
    const text = product.priceTick ? exact.toNearest(product.priceTick, Money.ROUND_HALF_UP).toFixed() : exact.toFixed(marketPriceDecimals(assetId, product.currency))
    return decimalInput.test(text) && new Money(text).gt(0) ? text : null
  }
  // Both prices of a reserved order start at the current one and stay there. Fields the member has written in are left alone.
  let reserved = reservedDraft
  if (method === 'reserved' && product) {
    if (reserved?.productId !== product.id) reserved = { productId: product.id, watch: null, order: null, start: null }
    const now = reserved.watch === null || reserved.order === null ? referencePrice && inputPrice(referencePrice) : null
    if (now) reserved = { ...reserved, watch: reserved.watch ?? now, order: reserved.order ?? now, start: reserved.watch === null ? now : reserved.start }
    if (reserved !== reservedDraft) setReservedDraft(reserved)
  }
  const reservedPrices = reserved && reserved.productId === product?.id ? reserved : null
  function setPrice(value: string) {
    if (!product) return
    if (method === 'reserved') setReservedDraft(current => current && { ...current, order: value })
    else setDraft({ productId: product.id, value })
  }
  const setWatchPrice = (value: string) => setReservedDraft(current => current && { ...current, watch: value })
  /** After an order: the next one starts at the price of then. */
  const refillReserved = useCallback(() => setReservedDraft(null), [])
  function selectOrderMethod(next: OrderMethod) {
    setMethod(next)
    if (next === 'reserved') refillReserved()
    if (next !== 'limit' || !product || quote.currency !== product.currency || quote.value === null || quote.lastValue || quote.domesticMarket?.lastDisplayOnly) return
    const value = inputPrice(quote.value)
    if (value) setDraft({ productId: product.id, value })
  }
  const price = method === 'reserved' ? reservedPrices?.order ?? '' : draft && draft.productId === product?.id ? draft.value : ''
  const watchPrice = reservedPrices?.watch ?? ''
  // The price filled in is no choice yet, even once the market has moved away from it.
  const watchUntouched = watchPrice !== '' && watchPrice === reservedPrices?.start
  const watchDirection = method === 'reserved' && !watchUntouched && !reservedOrderError({ side: 'buy', watchPrice, orderPrice: price, referencePrice, priceTick: product?.priceTick })
    ? reservedDirection(watchPrice, referencePrice) : null
  return { method, type: method === 'market' ? 'market' as const : 'limit' as const, selectOrderMethod, price, setPrice, watchPrice, setWatchPrice, watchUntouched, refillReserved, referencePrice, watchDirection }
}
