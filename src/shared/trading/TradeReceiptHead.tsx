import type { ReactNode } from 'react'
import { arenaDate } from '../../lib/arena/api'
import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'

/** Visible heading of the practice and Arena trade detail dialogs: "<종목> 매수|매도" and the time. */
export function TradeReceiptHead({ icon, name, side, label, time, nav }: { icon?: string; name: string; side?: string; label: string; time?: string | null; nav?: ReactNode }) {
  return <div className="personal-receipt-asset flex items-center gap-3">
    <HomeAssetIcon symbol={icon ?? 'market-index'} size={40} />
    <div className="min-w-0 flex-1">
      <h3>{name} <span data-side={side}>{label}</span></h3>
      {time && <time dateTime={time}>{arenaDate(time)}</time>}
    </div>
    {nav}
  </div>
}
