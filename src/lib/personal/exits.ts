import { useEffect, useState } from 'react'
import Decimal from 'decimal.js'
import { MemberApiError } from '../account/api'
import { activeExits, personalError, type ExitOrder, type ExitPrices, type Product } from './api'

const priceInput = /^\d{1,30}(\.\d{1,18})?$/

/** Problem with the entered stop-loss / take-profit pair, or null when it can be sent. */
export function exitPriceError(stopLoss: string, takeProfit: string): string | null {
  const stop = stopLoss.trim(), take = takeProfit.trim()
  if (!stop && !take) return '손절가나 익절가 중 하나는 입력해 주세요.'
  for (const value of [stop, take]) if (value && (!priceInput.test(value) || new Decimal(value).lte(0))) return '가격은 0보다 큰 숫자로 입력해 주세요.'
  if (stop && take && new Decimal(stop).gte(take)) return '손절가는 익절가보다 낮아야 해요.'
  return null
}

export function exitPrices(stopLoss: string, takeProfit: string): ExitPrices {
  return { ...(stopLoss.trim() ? { stopLoss: stopLoss.trim() } : {}), ...(takeProfit.trim() ? { takeProfit: takeProfit.trim() } : {}) }
}

/** Active stop-loss / take-profit conditions, reread whenever the workspace revision moves. */
export function useActiveExits(revision: number) {
  const [state, setState] = useState<{ revision: number; items: ExitOrder[]; error?: string }>({ revision: -1, items: [] })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let current = true
    activeExits().then(
      page => { if (current) setState({ revision, items: page.items }) },
      // A server without personal exits answers 404: show nothing rather than an error.
      error => { if (current) setState(previous => error instanceof MemberApiError && error.status === 404 ? { revision, items: [] } : { revision, items: previous.items, error: personalError(error) }) })
    return () => { current = false }
  }, [revision, retry])
  return { ...state, loading: state.revision !== revision, reload: () => setRetry(n => n + 1) }
}

export function exitProduct(exit: Pick<ExitOrder, 'marketId' | 'currency'>, products: Product[]) {
  return products.find(product => product.marketId === exit.marketId && product.currency === exit.currency)
}
