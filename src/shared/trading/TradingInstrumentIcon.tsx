import { personalAsset } from '../../lib/personal/api'
import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'

export function TradingInstrumentIcon({ marketId }: { marketId: string }) {
  const icon = <HomeAssetIcon symbol={personalAsset({ marketId })?.icon ?? 'market-index'} />
  if (marketId !== 'binance-openai') return icon
  return <span className="terminal-ipo-icon"><span className="terminal-ipo-label">IPO 예정</span>{icon}</span>
}
