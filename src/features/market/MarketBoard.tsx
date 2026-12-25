import { lazy, Suspense, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { MarketDataProvider } from '../../lib/market/context'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { usePreferences } from '../../lib/preferences-context'
import { devExamples, useDevExample } from '../../lib/use-dev-example'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { SideFoldButton, SideOpenButton, useSideFold } from '../../shared/ui/SideFold'
import { ChatColumn, ChatOpenButton, useSideChat } from '../chat/SideChat'
import { boardAssetIds, useBoardGroups } from './board-groups'
import { useNews } from './market-news'
import { MarketBoardCards } from './MarketBoardCards'
import { MarketNews } from './MarketNews'
import { MarketPromotions } from './MarketPromotions'
import { MarketSideBanner } from './MarketSideBanner'
import { MarketSummary } from './MarketSummary'
import { MarketTape } from './MarketTape'
import { PriceGuidePopover } from './PriceGuidePopover'
import './market-board.css'

// DEV stands here itself: only then does a production build leave the example out.
const NewsExample = import.meta.env.DEV && devExamples ? lazy(() => import('./MarketNewsExample')) : null

// Three columns of rows need about 1080px between whatever stands beside them.
const threeColumns = [1180, 1440, 1840].map(width => window.matchMedia(`(min-width: ${width}px)`))
function watchColumns(listener: () => void) {
  for (const width of threeColumns) width.addEventListener('change', listener)
  return () => { for (const width of threeColumns) width.removeEventListener('change', listener) }
}

/** The market on a wide screen: the board, with the news and the chat on either side while the server has them and the reader has not folded them. */
export function MarketBoard() {
  const { t } = usePreferences()
  const newsExample = useDevExample('news')
  const [newsFolded, foldNews] = useSideFold('news'), [chatFolded, foldChat] = useSideFold('chat')
  const { search } = useLocation()
  // An address that names a filing opens it, folded or not.
  const newsWanted = !newsFolded || new URLSearchParams(search).has('filing')
  const served = useNews(newsWanted)
  const newsOpen = served.open || newsExample, news = newsOpen && newsWanted
  const sideChat = useSideChat(), chat = sideChat.shown && !chatFolded
  const sides = Number(news) + Number(chat)
  const columns = useSyncExternalStore(watchColumns, () => threeColumns[sides]?.matches ?? false) ? 3 : 2
  const groups = useBoardGroups()
  const newsFold = <SideFoldButton side="news" onFold={() => foldNews(true)} />
  return <MarketDataProvider marketDisplay lazy ids={[...boardAssetIds, kospiEstimateId]}>
    <div className="market-board pt-[calc(var(--board-top)-var(--ob-header)+12px)] text-foreground data-chat:mr-[calc(var(--rail-right)-16px)] data-news:ml-[calc(var(--rail-left)-16px)]" data-news={news || undefined} data-chat={chat || undefined}>
      <h1 className="sr-only">마켓</h1>
      <MarketTape />
      <div className="market-board-main mx-auto grid max-w-[1200px] content-start gap-3 [--card-row:36px] data-[columns=3]:[@media(min-height:1000px)]:[--card-row:40px]" data-columns={columns}>
        <MarketSummary columns={columns} />
        <div className="flex items-center justify-between gap-3 text-[13px]/5 text-(color:--card-head-soft) [&_button]:text-[13px]"><p>{t('marketPriceNotice')}</p><PriceGuidePopover /></div>
        <MarketBoardCards groups={groups} columns={columns} />
        {!news && <div className="market-board-promotions min-w-0"><ErrorBoundary message="마켓 소식을 표시할 수 없습니다."><MarketPromotions /></ErrorBoundary></div>}
      </div>
      {news && <ErrorBoundary message="뉴스를 표시할 수 없습니다."><Suspense fallback={null}>{served.open ? <MarketNews items={served.items} older={served.older} fold={newsFold}><MarketSideBanner /></MarketNews> : NewsExample && <NewsExample fold={newsFold}><MarketSideBanner /></NewsExample>}</Suspense></ErrorBoundary>}
      {chat && <ChatColumn live={sideChat.live} className="top-(--board-top) right-0 z-10 w-(--board-chat)" onFold={() => foldChat(true)} />}
      {newsOpen && !news && <SideOpenButton side="news" onOpen={() => foldNews(false)}>뉴스</SideOpenButton>}
      {sideChat.shown && !chat && <ChatOpenButton onOpen={() => foldChat(false)} />}
    </div>
  </MarketDataProvider>
}
