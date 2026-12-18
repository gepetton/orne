import { useState, type ReactNode } from 'react'
import { useArenaListPoll } from '../../lib/arena/arena-notices'
import { tradingPath } from '../../lib/arena/trading'
import { useArenaRead } from '../../lib/arena/use-arena'

export type ArenaHistoryOrder = {
  orderId: string; type: string; productRuleId: string; code: string; instrumentId: string; marketId: string; unit: string
  side?: string; direction?: string; currency: string; status: string; createdAt: string
  requestedQuantity: string; filledQuantity: string; remainingQuantity: string; cancelledQuantity: string
  limitPrice: string | null; executionId?: string | null; entryId?: string | null
  leverage?: number | null; reduceOnly?: boolean; openedQuantity?: string; closedQuantity?: string
  stopLoss?: string | null; takeProfit?: string | null
}
type Page = { items: ArenaHistoryOrder[]; nextCursor: string | null }

export function ArenaOrderPages({ id, mode, revision, children }: {
  id: string; mode: 'spot' | 'futures'; revision: number; children: (items?: ArenaHistoryOrder[], firstPage?: boolean) => ReactNode
}) {
  const listPoll = useArenaListPoll()
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const after = cursors.at(-1)
  const params = new URLSearchParams({ limit: '5' })
  if (after) params.set('after', after)
  const query = useArenaRead<Page>(`${tradingPath(id)}/${mode}-order-history?${params}`, true, revision, true, listPoll)
  // Older deployments still serve the separate order and execution lists.
  if (!after && query.errorStatus === 404 && !query.data) return children()
  const next = query.data?.nextCursor
  return <>
    {query.data && children(query.data.items, !after)}
    {query.error && <p role="alert">{query.error} <button onClick={query.reload}>다시 확인</button></p>}
    {(cursors.length > 1 || next) && <nav className="activity-order-pages flex items-center justify-center gap-2 text-[12px]" aria-label="주문 내역 페이지">
      <button type="button" disabled={cursors.length === 1} onClick={() => setCursors(cursors.slice(0, -1))}>이전</button>
      <span aria-current="page" aria-live="polite">{cursors.length}<span className="sr-only"> 페이지</span></span>
      <button type="button" disabled={!next || query.loading || !!query.error} onClick={() => next && setCursors([...cursors, next])}>다음</button>
    </nav>}
  </>
}
