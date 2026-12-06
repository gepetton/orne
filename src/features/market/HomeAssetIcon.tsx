import { useState } from 'react'
import { OrneBadge } from '../../shared/icons/OrneIcon'
import type { OrneIconName } from '../../shared/icons/OrneIcon'
import { brands, commodityIcons, etfMarks, marketIconPath } from '../../lib/market/asset-artwork'
import './etf-icon.css'

const logoIdentifiers: Record<string, string> = {
  '000660': 'domain/skhynix.com',
  '005380': 'domain/hyundai.com', '035420': 'domain/navercorp.com',
  NVDA: 'domain/nvidia.com', AAPL: 'domain/apple.com', TSLA: 'domain/tesla.com',
  MSFT: 'domain/microsoft.com', OPENAI: 'domain/openai.com',
  SPACEX: 'domain/spacex.com',
}
const logoClientId = import.meta.env.VITE_BRANDFETCH_CLIENT_ID?.trim()

// A company without a loadable logo keeps its icon slot with the first letter of its name.
function AssetMarker({ label }: { label: string }) {
  // The letter is drawn by CSS so it never joins the row's text content.
  return <span className="home-asset-icon is-marker text-[12px] font-semibold" data-initial={Array.from(label)[0]} aria-hidden="true" />
}

function CompanyLogo({ src, symbol, brand, label }: { src: string; symbol: string; brand: string; label: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <AssetMarker label={label} />
  return <span className={`home-asset-icon is-brand asset-${brand}`} style={symbol === 'XRP' ? { backgroundColor: '#fff', borderRadius: '50%' } : undefined} aria-hidden="true">
    <img src={src} alt="" width="24" height="24" loading="lazy" decoding="async"
      referrerPolicy="strict-origin-when-cross-origin"
      style={{ filter: 'none', ...(brand === 'amazon' ? { backgroundColor: '#fff', borderRadius: 2 } : {}) }}
      onError={() => setFailed(true)} />
  </span>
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
  const brand = brands[symbol]
  if (!brand && indicatorIcons.has(symbol as OrneIconName)) {
    return <OrneBadge name={symbol as OrneIconName} size={size} glyphSize={size >= 48 ? 32 : size >= 32 ? 21 : 16} className="home-asset-icon is-semantic" aria-hidden="true" />
  }
  const identifier = logoIdentifiers[symbol]
  const src = marketIconPath(symbol) ?? (identifier && logoClientId
    ? `https://cdn.brandfetch.io/${identifier}/fallback/404?c=${encodeURIComponent(logoClientId)}` : undefined)
  const marker = label ?? symbol
  return src ? <CompanyLogo key={src} src={src} symbol={symbol} brand={brand ?? symbol.toLowerCase()} label={marker} /> : <AssetMarker label={marker} />
}
