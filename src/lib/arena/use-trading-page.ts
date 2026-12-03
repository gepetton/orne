import { useState } from 'react'
import { useArenaRead } from './use-arena'
import { tradingPath } from './trading'
export function useTradingPage<T>(id: string, suffix: string, revision: number, arrayPage = false, pollMs = 0, enabled = true) {
  const [cursor, setCursor] = useState<{ key: string; stack: (string | number | null)[] }>({ key: '', stack: [null] })
  const key = `${id}:${suffix}:${revision}`
  const stack = cursor.key === key ? cursor.stack : [null], after = stack.at(-1)
  const path = `${tradingPath(id)}/${suffix}?limit=20${after != null ? `&after=${encodeURIComponent(String(after))}` : ''}`
  const query = useArenaRead<{ items: T[]; nextCursor: string | number | null } | (T & { sequence: number })[]>(enabled ? path : null, true, revision, true, pollMs)
  const data = query.data
  const items: T[] = Array.isArray(data) ? data : data?.items ?? []
  const next = Array.isArray(data) ? arrayPage && data.length === 20 ? data.at(-1)?.sequence ?? null : null : data?.nextCursor ?? null
  return { ...query, items, next, previous: stack.length > 1, back: () => setCursor({ key, stack: stack.slice(0, -1) }), more: () => { if (next != null) setCursor({ key, stack: [...stack, next] }) } }
}
