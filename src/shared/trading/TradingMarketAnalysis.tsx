import { marketBinding } from '../../lib/market/api'
import { personalAsset, type Position, type Product } from '../../lib/personal/api'
import { ChartSkeleton } from '../chart/ChartSkeleton'
import LiveAssetDetail from '../../features/market/LiveAssetDetail'

export function TradingMarketAnalysis({ product, position, holding, sharedQuote = false, onBack }: { product: Pick<Product, 'marketId' | 'unit' | 'code'> | null; position?: Position; holding?: Position; sharedQuote?: boolean; onBack?: () => void }) {
  const instrument = product ?? holding
  const asset = instrument && personalAsset(instrument)
  const currency = asset && marketBinding(asset.id)?.currency
  const average = Number(position?.averageEntryPrice)
  const averageEntryPrice = asset && position && instrument && position.instrumentId === asset.id && position.currency === currency
    && position.unit === instrument.unit && Number(position.quantity) > 0 && Number.isFinite(average) && average > 0
    ? average : undefined
  if (asset) return <LiveAssetDetail key={asset.id} asset={asset} trading sharedQuote={sharedQuote} averageEntryPrice={averageEntryPrice} onBack={onBack} />
  return <div className="terminal-analysis">{product
    ? <div className="feature-empty text-center [background:var(--ob-feature-panel)]">{product.code} · 차트 연결 준비 중</div>
    : <ChartSkeleton loading={false} className="h-[350px]" />}</div>
}
