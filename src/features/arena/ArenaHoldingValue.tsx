import { useContext, useMemo, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { HoldingChartContext } from '../../lib/arena/live-equity'
import { formatTradeUnitPrice } from '../../lib/trading-format'
import { withCurrency } from '../../lib/currency'
import { MarketDataProvider } from '../../lib/market/context'
import { MarketContext, useLiveQuote } from '../../lib/market/state'
import { CompactAmount } from '../../shared/trading/HoldingAmount'

type Props = {
  instrumentId: string; selected: boolean; currency: string; quantity: string; settlementPrice?: string | null
  priceTick?: string | null; cost?: Decimal; capital?: Decimal | null; short?: boolean; showPositionSize?: boolean
}

const Money = Decimal.clone({ precision: 80 })

export function ArenaHoldingQuotes({ ids, selectedId, children }: { ids: string[]; selectedId?: string; children: ReactNode }) {
  const chart = useContext(MarketContext)
  const context = useMemo(() => ({ id: selectedId, store: chart }), [selectedId, chart])
  return <HoldingChartContext.Provider value={context}>
    <MarketDataProvider ids={ids.filter(id => id !== selectedId)} marketDisplay>{children}</MarketDataProvider>
  </HoldingChartContext.Provider>
}

export function ArenaHoldingValue(props: Props) {
  const chart = useContext(HoldingChartContext)?.store
  return props.selected && chart
    ? <MarketContext.Provider value={chart}><ValueCells {...props} /></MarketContext.Provider>
    : <ValueCells {...props} />
}

function ValueCells({ instrumentId, currency, priceTick, quantity, cost, capital = cost, short, showPositionSize, settlementPrice }: Props) {
  const quote = useLiveQuote(instrumentId)
  const price = settlementPrice === undefined ? quote.value : settlementPrice
  const priceCurrency = settlementPrice === undefined ? quote.currency : currency
  const notional = price == null ? null : new Money(price).mul(quantity)
  const pnl = notional != null && priceCurrency === currency && cost?.gt(0)
    ? notional.minus(cost).mul(short ? -1 : 1) : null
  const rate = pnl && capital?.gt(0) ? pnl.div(capital).mul(100).toFixed() : null
  const tick = priceCurrency === currency ? priceTick : null
  const amount = price == null ? '—' : withCurrency(formatTradeUnitPrice(price, priceCurrency, tick, instrumentId), priceCurrency)
  return <>
    <td>{amount}</td>
    {showPositionSize && <td><CompactAmount value={notional?.abs().toFixed()} unit={priceCurrency} showRawValue={false} /></td>}
    <td><CompactAmount value={pnl?.toFixed()} unit={currency} profit showRawValue={false} />
      {rate != null && <small><CompactAmount value={rate} unit="%" showRawValue={false} /></small>}
    </td>
  </>
}
