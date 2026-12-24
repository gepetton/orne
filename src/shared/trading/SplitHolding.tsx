import { splitHoldingNote, type SplitAdjustment } from '../../lib/trading/split'
import './trading-activity.css'

/** One line under a holding whose share count changed; same place as the halted line in practice and Arena. */
export function SplitHolding({ item }: { item?: SplitAdjustment }) {
  const note = item && splitHoldingNote(item)
  return note ? <span className="halted-holding split-holding">{note}</span> : null
}
