import { useLocation } from 'react-router-dom'
import { personalAsset } from '../../lib/personal/api'
import { practiceShareSnapshot } from '../../lib/asset-share'
import { ShareActions } from '../market/AssetShareActions'
import { BracketedPercent, CompactAmount } from '../../shared/trading/HoldingAmount'
import { AccountCard } from '../../shared/trading/AccountCard'
import { HoldingRail, HoldingRailRow } from '../../shared/trading/HoldingRail'

/*
 * DEVELOPMENT ONLY. Three holdings nobody has, with fixed amounts, for the page of a visitor.
 * What may still be bought is 100 million won less the value held.
 * ?holdings=off hides them. ?holdings=many shows seven under an account as long as one gets, which is not their sum.
 */
const rows = [
  ['binance-skhynix', 'KRW', '5', '1180000', '5818350', '-81650', '-1.38'], ['binance-nvda', 'USD', '14', '137.46', '1965.74', '41.3', '2.15'],
  ['binance-samsung', 'KRW', '10', '174854', '1805040', '56500', '3.23'], ['binance-aapl', 'USD', '3', '340', '1034.88', '14.88', '1.46'],
  ['binance-hyundai', 'KRW', '2', '331000', '654230', '-7770', '-1.17'], ['binance-tsla', 'USD', '1', '398.6', '392.2', '-6.4', '-1.61'],
  ['binance-naver', 'KRW', '3', '158000', '474000', '0', '0'],
] as const
const won = (value: string) => <CompactAmount value={value} unit="KRW" showRawValue={false} />
export default function HoldingExample({ selected, onChoose }: { selected?: string; onChoose: (marketId: string) => void }) {
  const many = new URLSearchParams(useLocation().search).get('holdings') === 'many'
  return <>
    <AccountCard share={<ShareActions capture={() => practiceShareSnapshot(many ? '-12.35' : '0.33', new Date().toISOString())} copyLabel="공유 문구 복사" />} valueName="보유 평가금액" value={won(many ? '100000000' : '10473713')} changeName="평가손익" change={<><CompactAmount value={many ? '-12345678' : '34735'} unit="KRW" profit showRawValue={false} /><BracketedPercent value={many ? '-12.35' : '0.33'} showRawValue={false} /></>}
      available={won(many ? '0' : '89526287')} />
    <HoldingRail>{rows.slice(0, many ? 7 : 3).map(([marketId, currency, quantity, average, proceeds, pnl, percent], position) => {
    const asset = personalAsset({ marketId })
    return <HoldingRailRow key={marketId} icon={asset?.icon ?? 'market-index'} name={asset?.name.ko ?? marketId} amounts={{ currency, pnl, percent, price: null, proceeds, krw: null }}
      quantity={<CompactAmount value={quantity} unit="주" showRawValue={false} />} average={average} position={position} selected={marketId === selected} onChoose={() => onChoose(marketId)} />
  })}</HoldingRail>
  </>
}
