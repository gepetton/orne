import { useSyncExternalStore } from 'react'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { useBoardGroups } from './board-groups'
import { useMarketSides } from './market-sides-context'
import { MarketBoardCards } from './MarketBoardCards'
import { MarketPromotions } from './MarketPromotions'
import { MarketSummary } from './MarketSummary'
import './market-board.css'

// Three columns of rows need about 1080px between whatever stands beside them.
const threeColumns = [1180, 1440, 1840].map(width => window.matchMedia(`(min-width: ${width}px)`))
function watchColumns(listener: () => void) {
  for (const width of threeColumns) width.addEventListener('change', listener)
  return () => { for (const width of threeColumns) width.removeEventListener('change', listener) }
}

/** The market on a wide screen, under the tape and between what MarketSides puts beside it, with the prices MarketSides reads. */
export function MarketBoard() {
  const { news, chat } = useMarketSides()
  const sides = Number(news) + Number(chat)
  const columns = useSyncExternalStore(watchColumns, () => threeColumns[sides]?.matches ?? false) ? 3 : 2
  const groups = useBoardGroups()
  return <div className="market-board text-foreground">
    <div className="market-board-main mx-auto grid max-w-[1200px] content-start gap-3 [--card-row:36px] data-[columns=3]:[@media(min-height:1000px)]:[--card-row:40px]" data-columns={columns}>
      <MarketSummary />
      <MarketBoardCards groups={groups} columns={columns} />
      <div className="market-board-promotions min-w-0"><ErrorBoundary message="마켓 소식을 표시할 수 없습니다."><MarketPromotions /></ErrorBoundary></div>
    </div>
  </div>
}
