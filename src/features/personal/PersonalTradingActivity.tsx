import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { personalAsset, personalPath, personalQuantityUnit, instrumentName, type Product, type Valuation } from '../../lib/personal/api'
import type { usePersonalPage } from '../../lib/personal/use-personal'
import { HoldingEmpty, HoldingQuantity, MobileHolding, MobileHoldingPrice, MobileHoldingValue } from '../../shared/trading/HoldingValues'
import { holdingProduct, useHolding, type LiveHoldingProps } from './holding-amounts'
import { HaltedHolding } from '../../shared/trading/HaltedHolding'
import { isHalted } from '../../lib/trading/halt'
import { SplitHolding } from '../../shared/trading/SplitHolding'
import { recentSplit, type SplitAdjustment } from '../../lib/trading/split'
import { useSplitAdjustments } from '../../lib/trading/use-split-adjustments'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { PersonalOrderHistory } from './PersonalOrderHistory'
import '../../shared/trading/trading-activity.css'

const tabs = ['보유 종목', '주문 내역'] as const
function LiveMobileValue(props: LiveHoldingProps) { return <MobileHoldingValue {...useHolding(props)} /> }
function LiveMobilePrice(props: LiveHoldingProps) { return <MobileHoldingPrice {...useHolding(props)} /> }

/** Phone holdings read as a list: what it is and how much on the left, its value and profit on the right. */
function MobileHoldings({ valuations, products, splits, onOpenChart }: { splits: SplitAdjustment[]; valuations: Valuation[]; products: Product[]; onOpenChart: (marketId: string) => void }) {
  return <ul className="mobile-holdings" aria-label="보유 종목별 수량과 평가 손익">{valuations.map(valuation => {
    const { position: p } = valuation
    const product = holdingProduct(valuation, products)
    const asset = personalAsset({ marketId: p.marketId })
    const name = asset?.name.ko ?? instrumentName(p.instrumentId)
    const unit = personalQuantityUnit(p)
    const step = product?.quantityStep ?? null
    return <MobileHolding key={p.marketId} icon={asset?.icon ?? 'market-index'} name={name} label={`${name} 차트 보기`} onOpen={asset && (() => onOpenChart(p.marketId))}
      details={<HoldingQuantity position={p} unit={unit} step={step} sellOnly={!!valuation.sellOnlyProduct} />}
      price={<LiveMobilePrice valuation={valuation} priceTick={product?.priceTick} />}
      notes={<>{isHalted(valuation.evidence) && <HaltedHolding at={valuation.evidence?.sourceAt} />}
        <SplitHolding item={recentSplit(splits, split => split.marketId === p.marketId)} /></>}
      value={<LiveMobileValue valuation={valuation} />} />
  })}</ul>
}

/** Holdings and orders on a phone. Beside the chart the holdings stand on the left and the orders in the ticket. */
export function PersonalTradingActivity({ revision, refresh, products, valuations, onOpenChart, pollMs = 15000 }: {
  revision: number; refresh: () => void; products: Product[]; valuations: ReturnType<typeof usePersonalPage<Valuation>>
  onOpenChart: (marketId: string) => void; pollMs?: number
}) {
  const [activeTab, setTab] = useState(0)
  const lastTab = tabs.length - 1
  // Read for the holdings shown, or once the orders are opened; a sold remainder appears only here.
  const splits = useSplitAdjustments('personal', `${personalPath}/split-adjustments`, valuations.items.length > 0 || activeTab > 0, revision)
  const id = useId(), buttons = useRef<(HTMLButtonElement | null)[]>([])
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index === lastTab ? 0 : index + 1) : event.key === 'ArrowLeft' ? (index === 0 ? lastTab : index - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? lastTab : null
    if (next === null) return
    event.preventDefault(); setTab(next); buttons.current[next]?.focus()
  }
  return <section className="personal-activity" aria-label="보유 및 거래 내역">
    <div className="activity-tabbar" role="tablist" aria-label="거래 내역 종류">{tabs.map((label, index) => <button key={label} ref={element => { buttons.current[index] = element }} id={`${id}-tab-${index}`} type="button" role="tab" aria-selected={activeTab === index} aria-controls={`${id}-panel-${index}`} tabIndex={activeTab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => navigate(event, index)}>{label}</button>)}</div>
    <section id={`${id}-panel-0`} role="tabpanel" aria-labelledby={`${id}-tab-0`} hidden={activeTab !== 0} tabIndex={0}>
      {valuations.items.length > 0 && <MobileHoldings splits={splits} valuations={valuations.items} products={products} onOpenChart={onOpenChart} />}
      {!valuations.loading && !valuations.error && !valuations.items.length && <HoldingEmpty>매수가 체결되면 수량과 평가 손익을 확인할 수 있어요.</HoldingEmpty>}
      <TradingPageControl data={valuations} />
    </section>
    <section id={`${id}-panel-1`} role="tabpanel" aria-labelledby={`${id}-tab-1`} hidden={activeTab !== 1} tabIndex={0}>
      <PersonalOrderHistory active={activeTab === 1} revision={revision} refresh={refresh} products={products} splits={splits} onOpenChart={onOpenChart} pollMs={pollMs} />
    </section>
  </section>
}
