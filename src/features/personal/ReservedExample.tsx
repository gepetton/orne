import { useState } from 'react'
import { MarketDataProvider } from '../../lib/market/context'
import { marketBinding } from '../../lib/market/api'
import { useLimitPriceDraft } from '../../lib/account/use-limit-price-draft'
import { personalAsset } from '../../lib/personal/api'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { QuantityInput } from '../../shared/trading/QuantityInput'
import { OrderTicketEstimate, OrderTicketFacts } from '../../shared/trading/OrderTicketSummary'
import { ReservedOrderFields } from '../../shared/trading/ReservedOrderFields'

/* DEVELOPMENT ONLY. The form of a reserved order for the page of a visitor. It sends nothing. */
type Props = { product: { id: string; marketId: string }; side: 'buy' | 'sell'; hidden?: boolean }
function Fields({ product, side, hidden }: Props) {
  const instrumentId = personalAsset(product)?.id ?? '', currency = marketBinding(instrumentId)?.currency ?? 'KRW'
  const rule = { ...product, currency, priceTick: currency === 'KRW' ? '1' : '0.01', maxQuantity: '1000' }
  const { price, setPrice, watchPrice, setWatchPrice, watchUntouched, referencePrice } = useLimitPriceDraft(rule, true, 'reserved')
  const [quantity, setQuantity] = useState('1')
  const amount = Number(price) > 0 && Number(quantity) > 0 ? String(Number(price) * Number(quantity)) : null
  if (hidden) return null
  return <>
    <div className="personal-order-scroll side-scroll">
      <ReservedOrderFields side={side} currency={currency} priceTick={rule.priceTick} referencePrice={referencePrice}
        watchPrice={watchPrice} setWatchPrice={setWatchPrice} watchUntouched={watchUntouched} orderPrice={price} setOrderPrice={setPrice}>
        <QuantityInput id="example-quantity" value={quantity} onChange={setQuantity} unit="주" />
        <OrderQuantityShortcuts product={rule} type="limit" quantity={quantity} setQuantity={setQuantity} />
      </ReservedOrderFields>
      <OrderTicketFacts id="example-facts" side={side} available={side === 'buy' ? '89,526,287원' : '10주'} />
    </div>
    <OrderTicketEstimate minimumId="example-minimum" minNotional={side === 'buy' ? currency === 'KRW' ? '5000' : '5' : null} currency={currency} feeRate="0.00015" amount={amount} />
  </>
}
export default function ReservedExample(props: Props) {
  const id = personalAsset(props.product)?.id
  return <MarketDataProvider ids={id ? [id] : []} includeKrw><Fields {...props} /></MarketDataProvider>
}
