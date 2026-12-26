import { useCallback, useState } from 'react'
import { memberApi, memberError } from '../account/api'
import { useOrderFeed } from '../trading/use-order-feed'
import { personalPath, type Order, type Page } from './api'

/** Read at once and divided into pages here. The server gives 100 at most. */
const chunkSize = 50
type Cursor = Page<Order>['nextCursor']
const idOf = (order: Order) => order.id

// Newest first: each piece asks for orders strictly older than the last row of the
// previous one, so new orders never shift or repeat rows.
async function readOrders(productId: string, after: Cursor, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: String(chunkSize), sort: 'desc' })
  if (productId) query.set('productId', productId)
  if (after !== null) query.set('after', String(after))
  const page = await memberApi<Page<Order>>(`${personalPath}/orders?${query}`, { signal })
  return checkOrderPage(page, after)
}

function checkOrderPage(page: Page<Order>, after: Cursor) {
  if (after === null) return page
  const limit = Number(after)
  if (page.items.some(order => typeof order.sequence === 'number' && !(order.sequence < limit))) throw new Error('INVALID_ORDER_CURSOR')
  if (page.nextCursor !== null && !(Number(page.nextCursor) < limit)) throw new Error('INVALID_ORDER_CURSOR')
  return page
}

/** `only` lets the page decide whose orders are read. Without it the reader picks with `selectProduct`. */
export function useOrderHistory(enabled: boolean, revision: number, pollMs = 15000, only?: string) {
  const [picked, setPicked] = useState('')
  const productId = only ?? picked
  const [knownProductIds, setKnownProductIds] = useState<string[]>([])
  const read = useCallback(async (after: Cursor, signal: AbortSignal) => {
    const page = await readOrders(productId, after, signal)
    if (!signal.aborted) setKnownProductIds(ids => [...new Set([...ids, ...page.items.map(order => order.productId)])])
    return page
  }, [productId])
  const feed = useOrderFeed<Order, NonNullable<Cursor>>({ feed: productId, enabled, revision, pollMs, idOf, read })
  return { ...feed, items: feed.items ?? [], error: feed.failure ? memberError(feed.failure) : undefined, productId, knownProductIds, selectProduct: setPicked }
}
