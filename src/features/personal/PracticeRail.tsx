import { instrumentName, personalAsset, personalQuantityUnit, type Product, type Valuation, type ValuationSummary } from '../../lib/personal/api'
import type { usePersonalPage } from '../../lib/personal/use-personal'
import { practiceShareSnapshot } from '../../lib/asset-share'
import { holdingQuoteId, partialTotalNote, valuedHolding } from '../../lib/personal/live-holdings'
import { haltedTotalNote, isHalted } from '../../lib/trading/halt'
import { recentSplit, type SplitAdjustment } from '../../lib/trading/split'
import { useLivePrices } from '../../lib/trading/use-live-prices'
import { AccountCard, AccountCardPlace } from '../../shared/trading/AccountCard'
import { BracketedPercent, CompactAmount } from '../../shared/trading/HoldingAmount'
import { HoldingRail, HoldingRailRow, useHeldOrder } from '../../shared/trading/HoldingRail'
import { ShareActions } from '../market/AssetShareActions'
import { holdingProduct, useHolding, useHoldingTotals } from './holding-amounts'

type RailProps = { splits: SplitAdjustment[]; valuations: ReturnType<typeof usePersonalPage<Valuation>>; products: Product[]; complete: boolean; summary?: ValuationSummary; awaited: boolean; selectedMarket?: string; onChoose: (marketId: string) => void }
function RailRow({ valuation, product, splits, selectedMarket, position, onChoose }: { valuation: Valuation; product?: Product; position: number } & Pick<RailProps, 'splits' | 'selectedMarket' | 'onChoose'>) {
  const { marketId, instrumentId, quantity, averageEntryPrice } = valuation.position, asset = personalAsset({ marketId })
  return <HoldingRailRow icon={asset?.icon ?? 'market-index'} name={asset?.name.ko ?? instrumentName(instrumentId)} amounts={useHolding({ valuation, priceTick: product?.priceTick })}
    quantity={<CompactAmount value={quantity} unit={personalQuantityUnit(valuation.position)} quantityStep={product?.quantityStep ?? null} showRawValue={false} />} average={averageEntryPrice}
    halted={isHalted(valuation.evidence) ? { at: valuation.evidence?.sourceAt } : undefined} split={recentSplit(splits, split => split.marketId === marketId)}
    selected={marketId === selectedMarket} position={position} onChoose={asset && (() => onChoose(marketId))} />
}
/** The account and what is held, at the head of the left column. */
export function PracticeRail({ valuations, products, complete, summary, awaited, ...row }: RailProps) {
  const returnPercent = summary?.netReturnPercent
  const { shown, totals } = useHoldingTotals(valuations.items, complete, summary)
  const price = useLivePrices()
  const held = useHeldOrder(valuations.items, ({ position: p }) => `${p.marketId} ${p.quantity}`, item => valuedHolding(item, price(holdingQuoteId(item.position))).krw)
  const reading = !totals && awaited
  return <>
    {reading ? <AccountCardPlace /> : <AccountCard
      share={(summary || awaited) && <ShareActions capture={summary && returnPercent != null ? () => practiceShareSnapshot(returnPercent, summary.evaluatedAt) : null} copyLabel="공유 문구 복사" />}
      valueName="보유 평가금액" value={<CompactAmount value={totals?.netProceedsKrw} unit="KRW" />}
      changeName="평가손익" change={<><CompactAmount value={totals?.unrealizedNetKrw} unit="KRW" profit />
        {totals?.netReturnPercent != null && <BracketedPercent value={totals.netReturnPercent} />}</>}
      available={summary ? summary.availableBuyAmountKrw !== undefined && <CompactAmount value={summary.availableBuyAmountKrw} unit="KRW" /> || null : awaited ? <CompactAmount value={null} unit="KRW" /> : null}
      notes={[!!summary?.haltedQuoteAt && haltedTotalNote, !shown && summary?.status === 'partial' && partialTotalNote]} />}
    {held.length > 0 && <HoldingRail page={valuations}>
      {held.map((valuation, position) => <RailRow key={valuation.position.marketId} valuation={valuation} position={position} product={holdingProduct(valuation, products)} {...row} />)}
    </HoldingRail>}
  </>
}
