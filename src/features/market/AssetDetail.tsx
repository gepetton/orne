import LiveAssetDetail from './LiveAssetDetail'
import LiveObservationDetail from './LiveObservationDetail'
import type { marketPageAssets } from '../../lib/detail-assets'
import { observationBinding } from '../../lib/market/observations'
import './asset-detail.css'

export function AssetDetail({ asset }: { asset: (typeof marketPageAssets)[number] }) {
  return 'price' in asset && observationBinding(asset.id)
    ? <LiveObservationDetail key={asset.id} asset={asset} />
    : <LiveAssetDetail key={asset.id} asset={asset} />
}
