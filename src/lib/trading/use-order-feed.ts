import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/session'

export type OrderChunk<T, C> = { items: T[]; nextCursor: C | null }
type Result<T, C> = { feed: string; attempt: string; revision: number; items?: T[]; next: C | null; failure?: unknown }

/**
 * The newest orders, read in large pieces that the page divides itself. Every read starts again at the newest order and
 * goes as far as was asked for, so a new order never leaves a gap or shows one twice. `feed` names whose orders they are.
 */
export function useOrderFeed<T, C>({ feed, enabled = true, revision, pollMs, idOf, read }: {
  feed: string; enabled?: boolean; revision: number; pollMs: number; idOf: (order: T) => string; read: (after: C | null, signal: AbortSignal) => Promise<OrderChunk<T, C>>
}) {
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot)
  const member = auth.user?.member.id, key = `${member}:${feed}`
  const [asked, setAsked] = useState({ feed: key, chunks: 1, retry: 0 })
  const { chunks, retry } = asked.feed === key ? asked : { chunks: 1, retry: 0 }
  if (asked.feed !== key) setAsked({ feed: key, chunks: 1, retry: 0 })
  const attempt = `${chunks}:${retry}`
  const [result, setResult] = useState<Result<T, C>>()
  const reader = useRef({ read, idOf })
  useEffect(() => { reader.current = { read, idOf } }, [read, idOf])

  useEffect(() => {
    if (!enabled || !member) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    async function load() {
      if (running || controller.signal.aborted || document.hidden) return
      clearTimeout(timer)
      running = true
      try {
        const orders = new Map<string, T>()
        let next: C | null = null
        for (let chunk = 0; chunk < chunks && (chunk === 0 || next !== null); chunk++) {
          const page: OrderChunk<T, C> = await reader.current.read(next, controller.signal)
          for (const order of page.items) if (!orders.has(reader.current.idOf(order))) orders.set(reader.current.idOf(order), order)
          next = page.nextCursor
        }
        if (!controller.signal.aborted) setResult({ feed: key, attempt, revision, items: [...orders.values()], next })
      } catch (failure) {
        if (!controller.signal.aborted) setResult(previous => ({ ...(previous?.feed === key ? previous : { next: null }), feed: key, attempt, revision, failure }))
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
  }, [enabled, member, key, chunks, attempt, revision, pollMs])

  const current = result?.feed === key ? result : undefined
  const reading = current?.attempt !== attempt
  const again = useCallback((step: number) => setAsked(previous => previous.feed === key ? { ...previous, chunks: previous.chunks + step, retry: previous.retry + 1 } : previous), [key])
  return {
    items: current?.items, reading, failure: reading ? undefined : current?.failure,
    /** The rows are the answer to the last question, not those of before an order. */
    settled: !!current && !reading && current.revision === revision && !current.failure,
    hasMore: current?.next != null, more: () => { if (!reading && !current?.failure) again(1) }, retry: () => again(0),
  }
}
