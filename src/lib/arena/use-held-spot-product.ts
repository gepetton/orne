import type { Product } from './api'
import { tradingPath, type Position } from './trading'
import { useArenaRead } from './use-arena'

export function useHeldSpotProduct(competitionId: string, holding?: Position) {
  const path = holding ? `${tradingPath(competitionId)}/spot-positions/${encodeURIComponent(holding.productRuleId)}/product` : null
  const query = useArenaRead<Product>(path, true)
  const rule = query.data
  const product = rule && holding && rule.id === holding.productRuleId && rule.instrumentId === holding.instrumentId
    && rule.currency === holding.currency && rule.unit === holding.unit ? rule : undefined
  const error = query.error || (rule && !product ? '보유 종목의 주문 조건을 확인하지 못했어요.' : undefined)
  return { product, error, reload: query.reload }
}
