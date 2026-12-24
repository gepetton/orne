import type * as React from 'react'
import { OrneBadge } from '../../shared/icons/OrneIcon'
import type { OrneIconName } from '../../shared/icons/OrneIcon'
import { commodityIcons, etfMarks, markSizes, marketIconPath, tickerMarks } from '../../lib/market/asset-artwork'
import './etf-icon.css'

// An asset without an ORNE icon keeps its icon slot with the first letter of its name.
function AssetMarker({ label }: { label: string }) {
  // The letter is drawn by CSS so it never joins the row's text content.
  return <span className="home-asset-icon is-marker text-[12px] font-semibold" data-initial={Array.from(label)[0]} aria-hidden="true" />
}

const indicatorIcons = new Set<OrneIconName>([
  'oil-barrel', 'natural-gas', 'gold-bars', 'treasury', 'dollar-index', 'market-index',
  'volatility', 'sentiment', 'valuation', 'cpi-basket', 'pce-wallet', 'employment',
  'wages', 'policy-rate', 'short-rate', 'market-pulse',
])

export function HomeAssetIcon({ symbol, size = 24, label }: { symbol: string; size?: number; label?: string }) {
  const etf = etfMarks[symbol]
  if (etf) {
    return (
      <span className={`home-asset-icon is-brand asset-${symbol.toLowerCase()} etf-icon`} aria-hidden="true">
        <span className="etf-icon-face flex h-full w-full items-center justify-center gap-px rounded-[50%] whitespace-nowrap" style={{ background: etf.background, color: etf.color }} data-label={etf.label} data-second-line={etf.secondLine} />
      </span>
    )
  }
  if (commodityIcons.has(symbol)) {
    return <span className="home-asset-icon is-brand is-commodity" aria-hidden="true">
      <img src={marketIconPath(symbol)} alt="" width={size} height={size}
        decoding="async" style={{ filter: 'none' }} />
    </span>
  }
  if (indicatorIcons.has(symbol as OrneIconName)) {
    return <OrneBadge name={symbol as OrneIconName} size={size} glyphSize={size >= 48 ? 32 : size >= 32 ? 21 : 16} className="home-asset-icon is-semantic" aria-hidden="true" />
  }
  const ticker = tickerMarks[symbol]
  if (ticker) {
    const sizes = markSizes(ticker)
    const style = {
      background: ticker.background, color: ticker.color ?? '#fff',
      '--mark-first': `${sizes.first}cqi`, '--mark-second': `${sizes.second}cqi`,
    } as React.CSSProperties
    return (
      <span className="home-asset-icon is-brand etf-icon is-ticker" aria-hidden="true">
        <span className="etf-icon-face flex h-full w-full items-center justify-center gap-px rounded-[50%] whitespace-nowrap" data-label={ticker.label} data-second-line={ticker.secondLine} style={style} />
      </span>
    )
  }
  return <AssetMarker label={label ?? symbol} />
}
