import { lazy, Suspense, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { loadChunk } from '../../lib/lazy-with-reload'
import { MarketDataProvider } from '../../lib/market/context'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { ChatColumn } from '../chat/ChatPlaces'
import { useChatAccess } from '../chat/chat-access'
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

const LiveChatRoom = lazy(() => loadChunk('chat', () => import('../chat/LiveChatRoom')).then(module => ({ default: module.LiveChatRoom })))
// The development server fills what the real server has not opened with examples; ?news=off and ?chat=off hide them.
const examples = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test'
const ChatExample = examples ? lazy(() => import('../chat/ChatExample')) : null
const NewsExample = examples ? lazy(() => import('./MarketNewsExample')) : null
function useExample(name: 'news' | 'chat') {
  const { search } = useLocation()
  if (!examples) return false
  const asked = new URLSearchParams(search).get(name)
  try {
    if (asked) sessionStorage.setItem(`orne:dev-${name}`, asked)
    return sessionStorage.getItem(`orne:dev-${name}`) !== 'off'
  } catch { return asked !== 'off' }
}

// Three columns of rows need about 1080px between whatever stands beside them.
const threeColumns = [1180, 1440, 1840].map(width => window.matchMedia(`(min-width: ${width}px)`))
function watchColumns(listener: () => void) {
  for (const width of threeColumns) width.addEventListener('change', listener)
  return () => { for (const width of threeColumns) width.removeEventListener('change', listener) }
}

/** The market on a wide screen: the board, with the news and the chat on either side while the server has them. */
export function MarketBoard() {
  const { t } = usePreferences()
  const newsExample = useExample('news')
  const served = useNews()
  const news = served.open || newsExample
  const chatExample = useExample('chat')
  const chatOpen = useChatAccess().open
  const chat = chatOpen || chatExample
  const sides = Number(news) + Number(chat)
  const columns = useSyncExternalStore(watchColumns, () => threeColumns[sides]?.matches ?? false) ? 3 : 2
  const groups = useBoardGroups()
  return <MarketDataProvider marketDisplay lazy ids={[...boardAssetIds, kospiEstimateId]}>
    <div className="market-board" data-news={news || undefined} data-chat={chat || undefined}>
      <h1 className="sr-only">마켓</h1>
      <MarketTape />
      <div className="market-board-main" data-columns={columns}>
        <MarketSummary />
        <MarketBoardCards groups={groups} columns={columns} />
        <div className="market-board-notice"><p>{t('marketPriceNotice')}</p><PriceGuidePopover /></div>
        {!news && <div className="market-board-promotions"><ErrorBoundary message="마켓 소식을 표시할 수 없습니다."><MarketPromotions /></ErrorBoundary></div>}
      </div>
      {news && <ErrorBoundary message="뉴스를 표시할 수 없습니다."><Suspense fallback={<div className="market-news" />}>{served.open ? <MarketNews items={served.items}><MarketSideBanner /></MarketNews> : NewsExample && <NewsExample><MarketSideBanner /></NewsExample>}</Suspense></ErrorBoundary>}
      {chat && <ChatColumn><ErrorBoundary message="채팅을 표시할 수 없습니다."><Suspense fallback={null}>{chatOpen ? <LiveChatRoom /> : ChatExample && <ChatExample />}</Suspense></ErrorBoundary></ChatColumn>}
    </div>
  </MarketDataProvider>
}
