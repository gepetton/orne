import { ChartSkeleton } from '../chart/ChartSkeleton'
import { AccountCardPlace } from './AccountCard'
import { TradingRail } from './TradingRail'
import './trading-terminal.css'

/** Holds the place of the list, the chart and the ticket while practice or the Arena gets ready. */
export function TradingSkeleton({ label, account = false }: { label: string; account?: boolean | 'arena' }) {
  return <div className="terminal-workspace" aria-busy="true" aria-label={label}>
    <TradingRail className="md:pt-3">{account && <div className="hidden md:block"><AccountCardPlace arena={account === 'arena'} /></div>}<div className="space-y-6 p-5" aria-hidden="true">{[0, 1, 2, 3].map(row => <div key={row} className="h-8 rounded bg-line/40 motion-safe:animate-pulse" />)}</div></TradingRail>
    <ChartSkeleton className="h-[430px]" />
    <div className="space-y-6 p-5" aria-hidden="true">{[0, 1, 2].map(row => <div key={row} className="h-11 rounded bg-line/40 motion-safe:animate-pulse" />)}</div>
  </div>
}
