import { useEffect, useRef, useState } from 'react'
import { memberApi, memberError } from '../account/api'
import { personalPath, type Order, type Page } from './api'

const pageSize = 5
type Cursor = Page<Order>['nextCursor']

async function readPage(productId: string, after: Cursor, limit: number, signal: AbortSignal) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (productId) query.set('productId', productId)
  if (after !== null) query.set('after', String(after))
  const page = await memberApi<Page<Order>>(`${personalPath}/orders?${query}`, { signal })
  if (page.nextCursor !== null && Number(page.nextCursor) <= Number(after)) throw new Error('INVALID_ORDER_CURSOR')
  return page
}

async function readThroughLatest(productId: string, after: Cursor, signal: AbortSignal) {
  const items: Order[] = []
  let cursor = after
  do {
    const data = await readPage(productId, cursor, 100, signal)
    items.push(...data.items)
    cursor = data.nextCursor
  } while (cursor !== null)
  return items
}

export function useOrderHistory(enabled: boolean, revision: number, pollMs = 15000) {
  const [productId, setProductId] = useState('')
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [knownProductIds, setKnownProductIds] = useState<string[]>([])
  const [result, setResult] = useState<{ key: string; items?: Order[]; hasNext?: boolean; error?: string }>()
  const snapshot = useRef<{ productId: string; items: Order[] } | null>(null)
  const key = `${productId}:${page}:${retry}`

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
        // The current API has an ascending cursor. Load the history once per filter,
        // then refresh just the selected slice and include new orders on the first page.
        const cached = snapshot.current?.productId === productId ? snapshot.current.items : []
        const end = cached.length - (page - 1) * pageSize
        const start = Math.max(0, end - pageSize)
        const after = cached[start - 1]?.sequence ?? null
        const orders = page === 1
          ? await readThroughLatest(productId, after, controller.signal)
          : (await readPage(productId, after, end - start, controller.signal)).items
        if (controller.signal.aborted) return
        const items = [...cached.slice(0, start), ...orders, ...cached.slice(end)]
        snapshot.current = { productId, items }
        const displayEnd = items.length - (page - 1) * pageSize
        const displayStart = Math.max(0, displayEnd - pageSize)
        setKnownProductIds(ids => [...new Set([...ids, ...orders.map(order => order.productId)])])
        setResult({ key, items: items.slice(displayStart, displayEnd).reverse(), hasNext: displayStart > 0 })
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
  }, [enabled, productId, page, key, revision, pollMs])

  const current = result?.key === key ? result : undefined
  const hasNext = current?.hasNext ?? false
  return {
    items: current?.items ?? [], loading: !current, error: current?.error,
    productId, knownProductIds, page, hasNext,
    selectProduct: (id: string) => { setProductId(id); setPage(1) },
    back: () => setPage(previous => Math.max(1, previous - 1)),
    more: () => { if (hasNext) setPage(current => current === page ? current + 1 : current) },
    retry: () => setRetry(previous => previous + 1),
  }
}
