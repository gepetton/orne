import { useCallback, useState } from 'react'
import { useArenaRead } from './use-arena'
import { readArena } from './api'
import { tradingPath } from './trading'

const pageSize = 20
type Cursor = string | number | null
type Wire<T> = { items: T[]; nextCursor: Cursor } | (T & { sequence: number })[]
type Pages<T> = { items: T[]; next: Cursor; pages: number }

/** Rereads every page asked for as one snapshot, so a fill cannot leave stale rows further down. */
export function useTradingPage<T>(id: string, suffix: string, revision: number, arrayPage = false, pollMs = 0, enabled = true) {
  const path = `${tradingPath(id)}/${suffix}?limit=${pageSize}`
  const [wanted, setWanted] = useState({ path, pages: 1 })
  const pages = wanted.path === path ? wanted.pages : 1
  const read = useCallback(async (first: string, privateRead: boolean, signal: AbortSignal): Promise<Pages<T>> => {
    const items: T[] = [], seen = new Set<string>()
    let next: Cursor = null
    for (let index = 0; index < pages; index++) {
      const data: Wire<T> = await readArena<Wire<T>>(next === null ? first : `${first}&after=${encodeURIComponent(String(next))}`, privateRead, signal)
      const rows: T[] = Array.isArray(data) ? data : data.items
      items.push(...rows)
      next = Array.isArray(data) ? arrayPage && data.length === pageSize ? data.at(-1)?.sequence ?? null : null : data.nextCursor ?? null
      if (next === null) break
      if (seen.has(String(next))) throw new Error('REPEATED_CURSOR')
      seen.add(String(next))
    }
    return { items, next, pages }
  }, [pages, arrayPage])
  const query = useArenaRead<Pages<T>>(enabled ? path : null, true, revision, true, pollMs, read)
  const data = query.data
  const loading = !query.error && enabled && (!data || data.pages !== pages)
  const next = data?.next ?? null
  return { ...query, loading, items: data?.items ?? [], next, retry: query.reload,
    more: () => { if (next !== null && !loading) setWanted({ path, pages: pages + 1 }) } }
}
