import { haltedBadge, haltedPriceNote } from '../../lib/trading/halt'
import './trading-activity.css'

/** Badge and price time for a held instrument whose trading is halted; same in practice and Arena. */
export function HaltedHolding({ at }: { at?: string | null }) {
  return <span className="halted-holding">
    <span className="halted-badge">{haltedBadge}</span>
    <span className="halted-note">{haltedPriceNote(at)}</span>
  </span>
}
