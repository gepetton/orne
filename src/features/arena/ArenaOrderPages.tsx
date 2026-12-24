import { useState, type ReactNode } from 'react'
import { useArenaListPoll } from '../../lib/arena/arena-notices'
import { tradingPath } from '../../lib/arena/trading'
import type { Reserved } from '../../lib/trading/reserved-order'
import { useArenaRead } from '../../lib/arena/use-arena'
import { OrderPager, ReadError } from '../../shared/trading/TradingPageControl'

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
type Page = { items: ArenaHistoryOrder[]; nextCursor: string | null }

export function ArenaOrderPages({ id, revision, children }: {
  id: string; revision: number; children: (items?: ArenaHistoryOrder[]) => ReactNode
}) {
  const listPoll = useArenaListPoll()
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const after = cursors.at(-1)
  const params = new URLSearchParams({ limit: '5', includeEndSettlement: 'true' })
  if (after) params.set('after', after)
  const query = useArenaRead<Page>(`${tradingPath(id)}/spot-order-history?${params}`, true, revision, true, listPoll)
  // Older deployments still serve the separate order and execution lists.
  if (!after && query.errorStatus === 404 && !query.data) return children()
  const next = query.data?.nextCursor
  return <>
    {query.data && children(query.data.items)}
    {query.error && <ReadError message={query.error} onRetry={query.reload} />}
    <OrderPager page={cursors.length} hasNext={!!next} disabled={query.loading || !!query.error}
      onBack={() => setCursors(cursors.slice(0, -1))} onNext={() => next && setCursors([...cursors, next])} />
  </>
}
