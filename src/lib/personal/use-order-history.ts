import { useEffect, useState } from 'react'
import { memberApi, memberError } from '../account/api'
import { personalPath, type Order, type Page } from './api'

const pageSize = 5
type Cursor = Page<Order>['nextCursor']

// Newest first: each page asks for orders strictly older than the last row of the
// previous page, so new orders never shift or repeat rows on later pages.
async function readOrderPage(productId: string, after: Cursor, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: String(pageSize), sort: 'desc' })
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

export function useOrderHistory(enabled: boolean, revision: number, pollMs = 15000) {
  const [productId, setProductId] = useState('')
  // cursors[i] is the `after` value of page i + 1; the first page has none.
  const [cursors, setCursors] = useState<Cursor[]>([null])
  const [retry, setRetry] = useState(0)
  const [knownProductIds, setKnownProductIds] = useState<string[]>([])
  const [result, setResult] = useState<{ key: string; items?: Order[]; nextCursor?: Cursor; error?: string }>()
  const page = cursors.length
  const after = cursors[page - 1] ?? null
  const key = `${productId}:${page}:${after}:${retry}`

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    async function load() {
      if (running || controller.signal.aborted || document.hidden) return
      clearTimeout(timer)
      running = true
      try {
        const data = await readOrderPage(productId, after, controller.signal)
        if (controller.signal.aborted) return
        setKnownProductIds(ids => [...new Set([...ids, ...data.items.map(order => order.productId)])])
        setResult({ key, items: data.items, nextCursor: data.nextCursor })
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult(previous => ({ ...(previous?.key === key ? previous : undefined), key, error: memberError(error) }))
        }
      } finally {
        running = false
        if (!controller.signal.aborted && !document.hidden) timer = setTimeout(() => { void load() }, pollMs)
      }
    }
    function onVisibilityChange() {
      if (document.hidden) clearTimeout(timer)
      else void load()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, productId, after, key, revision, pollMs])

  const current = result?.key === key ? result : undefined
  const nextCursor = current?.nextCursor ?? null
  const hasNext = nextCursor !== null && !!current?.items?.length
  return {
    items: current?.items ?? [], loading: !current, error: current?.error,
    productId, knownProductIds, page, hasNext,
    selectProduct: (id: string) => { setProductId(id); setCursors([null]) },
    back: () => setCursors(previous => previous.length > 1 ? previous.slice(0, -1) : previous),
    more: () => { if (hasNext) setCursors(previous => previous.length === page ? [...previous, nextCursor] : previous) },
    retry: () => setRetry(previous => previous + 1),
  }
}
