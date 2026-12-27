import { useContext, useMemo, type ReactNode } from 'react'
import type Decimal from 'decimal.js'
import { arenaHolding, followedArena, type AccountValuation, type HaltedLeg, type Holding } from '../../lib/arena/live-equity'
import { MarketDataProvider } from '../../lib/market/context'
import { domesticMarketInstrument } from '../../lib/market/domestic-stock-quotes'
import { MarketContext } from '../../lib/market/state'
import { holdingQuoteId } from '../../lib/personal/live-holdings'
import { HoldingChartContext, LivePricesProvider, useLivePrice, useLivePrices } from '../../lib/trading/use-live-prices'
import { HoldingRailRow, useHeldOrder, type HoldingRailRowProps } from '../../shared/trading/HoldingRail'
import { MobileHoldingPrice, MobileHoldingValue, type HoldingAmounts } from '../../shared/trading/HoldingValues'

type ArenaHoldingProps = {
  snapshot?: AccountValuation; rule: string; instrumentId: string; currency: string; quantity: string
  priceTick?: string | null; cost?: Decimal; average?: string | null; halted?: HaltedLeg
}

/**
 * Holdings are worth the price orders fill at, as in practice. A domestic stock shows another price
 * on its chart, so only instruments with a single price share the chart's connection.
 */
export function ArenaHoldingQuotes({ rows, selectedId, snapshot, children }: {
  rows: Holding[]; selectedId?: string; snapshot?: AccountValuation; children: ReactNode
}) {
  const chart = useContext(MarketContext)
  const shared = selectedId && !domesticMarketInstrument(selectedId) ? selectedId : undefined
  const context = useMemo(() => ({ id: shared, store: chart }), [shared, chart])
  const followed = followedArena(snapshot, rows)
  const ids = followed.map(item => item.id.replace('|KRW', ''))
  // Only a won holding of a dollar instrument reads a won quote; dollars are converted at the server's rate.
  const wonQuotes = followed.some(item => item.id.endsWith('|KRW'))
  return <HoldingChartContext.Provider value={context}>
    <MarketDataProvider ids={ids.filter(id => id !== shared)} includeKrw={wonQuotes}>
      <LivePricesProvider items={followed}>{children}</LivePricesProvider>
    </MarketDataProvider>
  </HoldingChartContext.Provider>
}

function useAmounts({ snapshot, rule, instrumentId, currency, quantity, cost, halted, priceTick }: ArenaHoldingProps): HoldingAmounts {
  const live = useLivePrice(holdingQuoteId({ instrumentId, currency }))
  const valued = arenaHolding(snapshot, rule, quantity, currency, live)
  const pnl = valued && cost?.gt(0) ? valued.proceeds.minus(cost) : null
  return { currency, price: halted ? halted.price : live.price?.toFixed(), priceTick, proceeds: valued?.proceeds.toFixed(), krw: valued?.krw?.toFixed(),
    pnl: pnl?.toFixed(), percent: pnl && cost ? pnl.div(cost).mul(100).toFixed() : null }
}

type RailRow = { value: ArenaHoldingProps } & Omit<HoldingRailRowProps, 'amounts' | 'average' | 'halted' | 'position'>
function ArenaHoldingRailRow({ value, ...row }: RailRow & { position: number }) {
  return <HoldingRailRow {...row} average={value.average} halted={value.halted} amounts={useAmounts(value)} />
}
export function ArenaHoldingRailRows({ rows }: { rows: RailRow[] }) {
  const price = useLivePrices()
  const held = useHeldOrder(rows, ({ value }) => `${value.rule} ${value.quantity}`,
    ({ value }) => arenaHolding(value.snapshot, value.rule, value.quantity, value.currency, price(holdingQuoteId(value)))?.krw?.toFixed())
  return held.map((row, position) => <ArenaHoldingRailRow key={row.value.rule} {...row} position={position} />)
}
export function ArenaMobileHoldingValue(props: ArenaHoldingProps) { return <MobileHoldingValue {...useAmounts(props)} /> }
export function ArenaMobileHoldingPrice(props: ArenaHoldingProps) { return <MobileHoldingPrice {...useAmounts(props)} /> }
