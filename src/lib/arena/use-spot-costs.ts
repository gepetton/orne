import { useEffect, useRef, useState } from 'react'
import Decimal from 'decimal.js'
import { memberApi } from '../account/api'
import { tradingPath, type Position } from './trading'

const Money = Decimal.clone({ precision: 80 })
type Cost = { quantity: Decimal; amount: Decimal }
type Fill = { sequence: number; productRuleId: string; currency: string; side: string; quantity: string; cashAmount: string }

export function useSpotCosts(member: string, competition: string, positions: readonly Position[], revision: number) {
  const key = member + '/' + competition
  const cache = useRef({ key: '', cursor: 0, costs: new Map<string, Cost>() })
  const [result, setResult] = useState<typeof cache.current>()
  useEffect(() => {
    if (!positions.length) return
    const controller = new AbortController()
    async function refresh() {
      const previous = cache.current.key === key ? cache.current : undefined
      const costs = new Map(previous?.costs)
      let cursor = previous?.cursor ?? 0
      for (;;) {
        const page = await memberApi<{ items: Fill[]; nextCursor: number | null }>(
          tradingPath(competition) + '/spot-executions?limit=100&after=' + cursor, { signal: controller.signal })
        for (const fill of page.items) {
          if (!Number.isSafeInteger(fill.sequence) || fill.sequence <= cursor) throw new Error('Invalid execution sequence')
          cursor = fill.sequence
          const id = fill.productRuleId + '/' + fill.currency
          const held = costs.get(id) ?? { quantity: new Money(0), amount: new Money(0) }
          const q = new Money(fill.quantity)
          if (!q.gt(0)) throw new Error('Invalid execution quantity')
          if (fill.side === 'buy') costs.set(id, { quantity: held.quantity.plus(q), amount: held.amount.plus(fill.cashAmount) })
          else if (fill.side === 'sell' && held.quantity.gte(q)) {
            const remaining = held.quantity.minus(q)
            if (remaining.isZero()) costs.delete(id)
            else costs.set(id, { quantity: remaining, amount: held.amount.mul(remaining).div(held.quantity) })
          } else throw new Error('Invalid execution balance')
        }
        if (page.nextCursor == null) break
        if (!page.items.length || page.nextCursor !== cursor) throw new Error('Invalid execution cursor')
      }
      if (!controller.signal.aborted) {
        cache.current = { key, cursor, costs }
        setResult(cache.current)
      }
    }
    void refresh().catch(() => { if (!controller.signal.aborted) setResult(undefined) })
    return () => controller.abort()
  }, [key, competition, positions, revision])
  return result?.key === key ? result.costs : undefined
}
