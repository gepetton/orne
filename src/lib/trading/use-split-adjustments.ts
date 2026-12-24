import { useEffect, useState } from 'react'
import { memberApi, MemberApiError } from '../account/api'
import type { SplitAdjustment } from './split'

type Area = 'arena' | 'personal'
// The first read of each area tells whether the server has this route; after a 404 it is not asked again.
const missing = new Set<Area>()
const first = new Map<Area, Promise<unknown>>()

function request(area: Area, path: string): Promise<SplitAdjustment[]> {
  return memberApi<{ items: SplitAdjustment[] }>(path).then(data => Array.isArray(data.items) ? data.items : [], (error: unknown) => {
    if (!(error instanceof MemberApiError) || error.status !== 404) throw error
    missing.add(area)
    return []
  })
}

async function read(area: Area, path: string): Promise<SplitAdjustment[]> {
  const started = first.get(area)
  if (started) {
    await started
    return missing.has(area) ? [] : request(area, path)
  }
  // Registered before anything is awaited, so a second read in the same moment waits for this answer.
  const items = request(area, path)
  first.set(area, items.catch(() => { first.delete(area) }))
  return items
}

const none: SplitAdjustment[] = []
/**
 * Share splits of the member's own holdings, read when `enabled` and again when `revision` moves (a
 * pushed notice or the member's own order); never on a timer. A failed read keeps the last rows and
 * shows nothing, because the holdings themselves already carry the new quantity.
 */
export function useSplitAdjustments(area: Area, path: string, enabled: boolean, revision: number) {
  const [state, setState] = useState({ path: '', items: none })
  useEffect(() => {
    if (!enabled) return
    let current = true
    read(area, path).then(items => { if (current) setState(previous => previous.path === path && !previous.items.length && !items.length ? previous : { path, items }) }, () => {})
    return () => { current = false }
  }, [area, path, enabled, revision])
  return state.path === path ? state.items : none
}
