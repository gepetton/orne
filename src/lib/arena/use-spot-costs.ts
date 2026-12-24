import { useEffect, useMemo, useRef, useState } from 'react'
import { memberApi } from '../account/api'
import type { SplitAdjustment } from '../trading/split'
import { spotCosts, type Fill } from './spot-costs'
import { tradingPath, type Position } from './trading'

export function useSpotCosts(member: string, competition: string, positions: readonly Position[], revision: number, adjustments: readonly SplitAdjustment[]) {
  const key = member + '/' + competition
  const cache = useRef<{ key: string; cursor: number; fills: Fill[] }>({ key: '', cursor: 0, fills: [] })
  const [result, setResult] = useState<typeof cache.current>()
  useEffect(() => {
    if (!positions.length) return
    const controller = new AbortController()
    async function refresh() {
      const previous = cache.current.key === key ? cache.current : undefined
      const fills = [...previous?.fills ?? []]
      let cursor = previous?.cursor ?? 0
      for (;;) {
        const page = await memberApi<{ items: Fill[]; nextCursor: number | null }>(
          tradingPath(competition) + '/spot-executions?limit=100&after=' + cursor, { signal: controller.signal })
        for (const fill of page.items) {
          if (!Number.isSafeInteger(fill.sequence) || fill.sequence <= cursor) throw new Error('Invalid execution sequence')
          cursor = fill.sequence
          fills.push(fill)
        }
        if (page.nextCursor == null) break
        if (!page.items.length || page.nextCursor !== cursor) throw new Error('Invalid execution cursor')
      }
      if (!controller.signal.aborted) {
        cache.current = { key, cursor, fills }
        setResult(cache.current)
      }
    }
    void refresh().catch(() => { if (!controller.signal.aborted) setResult(undefined) })
    return () => controller.abort()
  }, [key, competition, positions, revision])
  const fills = result?.key === key ? result.fills : undefined
  return useMemo(() => {
    // Fills that do not add up leave the profit blank rather than wrong.
    try { return fills && spotCosts(fills, adjustments) } catch { return undefined }
  }, [fills, adjustments])
}
