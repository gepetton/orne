import { useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { MarketDataProvider } from '../../lib/market/context'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { SideFoldButton, SideOpenButton, useSideFold } from '../../shared/ui/SideFold'
import { ChatColumn, ChatOpenButton, useSideChat } from '../chat/SideChat'
import { boardAssetIds } from './board-groups'
import { MarketSidesContext } from './market-sides-context'
import { useNews } from './market-news'
import { MarketNews } from './MarketNews'
import { MarketTape } from './MarketTape'
import { OpenFiling } from './NewsLine'
import { useOpenFiling } from './use-open-filing'
import './market-sides.css'

// One subscription for the tape and the board. A list asks only for the prices in view.
const frameAssetIds = [...boardAssetIds, kospiEstimateId], noAssetIds: string[] = []

const wideEnough = window.matchMedia('(min-width: 1180px)')
function watchWide(listener: () => void) {
  wideEnough.addEventListener('change', listener)
  return () => wideEnough.removeEventListener('change', listener)
}

/**
 * The tape over, and the news and the chat on either side of, the market and of the page of every asset, on a wide screen, while the server has them and the reader has not folded them.
 * It stays from one of these pages to the next, so what is read or written in the sides stays too.
 */
export function MarketSides({ page, children }: { page: 'board' | 'detail'; children: ReactNode }) {
  const wide = useSyncExternalStore(watchWide, () => wideEnough.matches)
  const [newsFolded, foldNews] = useSideFold('news'), [chatFolded, foldChat] = useSideFold('chat')
  const served = useNews(!newsFolded, wide), sideChat = useSideChat(wide)
  const newsOpen = wide && served.open, news = newsOpen && !newsFolded
  const chat = sideChat.shown && !chatFolded
  const filing = useOpenFiling()
  const sides = useMemo(() => ({ news, chat, filings: wide }), [news, chat, wide])
  const detail = page === 'detail'
  // The cards of a narrow market page stand in the page themselves.
  if (!wide && !detail) return <>{children}<span hidden data-market-page="" /></>
  const newsFold = <SideFoldButton side="news" onFold={() => foldNews(true)} />
  // Narrower than the board an asset has only itself here, and no price of the tape is asked for.
  return <MarketDataProvider marketDisplay lazy ids={wide ? frameAssetIds : noAssetIds}><div className={wide ? 'pt-[calc(var(--board-top)-var(--ob-header)+12px)] data-chat:mr-[calc(var(--rail-right)-16px)] data-news:ml-[calc(var(--rail-left)-16px)]' : undefined} data-market-page="" data-market-frame={wide ? page : undefined} data-news={news || undefined} data-chat={chat || undefined}>
    {wide && <div className="market-sides market-tape text-foreground"><ErrorBoundary message="실시간 시세를 표시할 수 없습니다."><MarketTape /></ErrorBoundary></div>}
    <MarketSidesContext value={sides}>{children}</MarketSidesContext>
    {wide && <div className="market-sides text-foreground">
      {news && <ErrorBoundary message="뉴스를 표시할 수 없습니다."><MarketNews items={served.items} older={served.older} fold={newsFold} below={!detail} /></ErrorBoundary>}
      {chat && <ChatColumn live={sideChat.live} className="top-(--board-top) right-0 z-10 w-(--board-chat)" onFold={() => foldChat(true)} />}
      {newsOpen && !news && <div className={detail ? 'max-[1380px]:in-data-chat:invisible' : undefined}><SideOpenButton side="news" onOpen={() => foldNews(false)}>뉴스</SideOpenButton></div>}
      {sideChat.shown && !chat && <ChatOpenButton onOpen={() => foldChat(false)} />}
      {newsOpen && <OpenFiling filing={filing} items={served.items} />}
    </div>}
  </div></MarketDataProvider>
}
