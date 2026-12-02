import Decimal from 'decimal.js'
import { MemberApiError, memberApi } from '../account/api'
import { useArenaRead } from './use-arena'

export type AttachedExit = { mode: 'price' | 'percent'; stopLoss?: string; takeProfit?: string }
export type ExitEstimate = {
  mode: AttachedExit['mode']; stopLoss: string | null; takeProfit: string | null
  estimatedEntryPrice: string | null; estimatedStopLoss: string | null; estimatedTakeProfit: string | null
  warning: string | null
}
type Status = { capabilities?: { arenaEntryExits?: number } }

export function useEntryExitSupport(needed: boolean) {
  return useArenaRead<Status>(needed ? '/site-status' : null, true).data?.capabilities?.arenaEntryExits === 1
}

export async function requireEntryExitSupport() {
  const status = await memberApi<Status>('/site-status').catch(() => null)
  if (status?.capabilities?.arenaEntryExits !== 1) throw new MemberApiError(503, 'ATTACHED_EXIT_UNAVAILABLE')
}

export function exitEstimateMatches(request: AttachedExit, estimate?: ExitEstimate | null) {
  const same = (a?: string, b?: string | null) => a == null ? b == null : typeof b === 'string' && new Decimal(a).eq(b)
  return estimate?.mode === request.mode && same(request.stopLoss, estimate.stopLoss) && same(request.takeProfit, estimate.takeProfit)
}
