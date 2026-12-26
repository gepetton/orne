import { useCallback, type ReactNode } from 'react'
import { MemberApiError } from '../../lib/account/api'
import { useArenaListPoll } from '../../lib/arena/arena-notices'
import { tradingPath } from '../../lib/arena/trading'
import type { Reserved } from '../../lib/trading/reserved-order'
import { arenaError, readArena } from '../../lib/arena/api'
import { useOrderFeed, type OrderChunk } from '../../lib/trading/use-order-feed'
import { OrderHistoryPanel } from '../../shared/trading/OrderHistoryPanel'
import { OrderPager, useOrderPages, type OrderPages } from '../../shared/trading/order-pages'
import { ReadError } from '../../shared/trading/TradingPageControl'

export type ArenaHistoryOrder = {
  orderId: string; type: string; productRuleId: string; code: string; instrumentId: string; marketId: string; unit: string
  side?: string; direction?: string; currency: string; status: string; createdAt: string
  requestedQuantity: string; filledQuantity: string; remainingQuantity: string; cancelledQuantity: string
  limitPrice: string | null; executionId?: string | null
  /** Only for a share split: SPLIT_ADJUSTED cancelled the order, SPLIT_REMAINDER sold what was left over. */
  reason?: string | null
  /** Only on a limit order that was reserved. */
  reserved?: Reserved | null
}
/** What a list without an order of the instrument means. It is absent while that is not known: during a read and after a failed one. */
export type EmptyOrders = 'none' | 'read-on'
/** Read at once and divided into pages here. The server gives 100 at most. */
const chunkSize = 50
/** How many pieces in a row are searched for an order of the instrument. */
const searchedChunks = 5
const idOf = (order: ArenaHistoryOrder) => `${order.type}${order.orderId}`

export function ArenaOrderPages({ id, revision, rule, children }: {
  /** Asks for the orders of one instrument, for the ticket. A server that does not know the name yet answers with all of them, so pieces without one are read past. */
  id: string; revision: number; rule?: string; children: (items?: ArenaHistoryOrder[], empty?: EmptyOrders, pages?: OrderPages) => ReactNode
}) {
  const pollMs = useArenaListPoll()
  const read = useCallback(async (after: string | null, signal: AbortSignal) => {
    const asked = new URLSearchParams({ limit: String(chunkSize), includeEndSettlement: 'true' })
    if (rule) asked.set('productRuleId', rule)
    if (after) asked.set('after', after)
    for (let searched = 1; ; searched++) {
      const page = await readArena<OrderChunk<ArenaHistoryOrder, string>>(`${tradingPath(id)}/spot-order-history?${asked}`, true, signal)
      if (!rule) return page
      const items = page.items.filter(order => order.productRuleId === rule)
      if (items.length || !page.nextCursor || searched === searchedChunks) return { ...page, items }
      asked.set('after', page.nextCursor)
    }
  }, [id, rule])
  const feedName = `${id}:${rule ?? ''}`
  const { items, reading, failure, hasMore, more, retry } = useOrderFeed({ feed: feedName, revision, pollMs, idOf, read })
  const pages = useOrderPages({ feed: feedName, hasMore, more, size: rule ? undefined : 5 })
  // Older deployments still serve the separate order and execution lists.
  if (!items && failure instanceof MemberApiError && failure.status === 404) return rule ? <OrderHistoryPanel>{children()}</OrderHistoryPanel> : children()
  const empty = reading || failure ? undefined : hasMore ? 'read-on' : 'none'
  const waiting = pages.page + 1 >= pages.count && (reading || !!failure)
  const list = <>
    {items && children(items, empty, pages)}
    {!!failure && <div ref={pages.noticeBox} className="flow-root flex-none"><ReadError message={arenaError(failure)} onRetry={retry} /></div>}
  </>
  return rule ? <OrderHistoryPanel pages={pages} disabled={waiting}>{list}</OrderHistoryPanel> : <>{list}<OrderPager pages={pages} disabled={waiting} /></>
}
