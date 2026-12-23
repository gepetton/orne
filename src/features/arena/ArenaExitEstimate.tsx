import type { ExitEstimate } from '../../lib/arena/attached-exit'
import { unitPriceLabel } from '../../lib/currency'
import { useToastWhen } from '../../shared/ui/Toast'

export function ArenaExitEstimate({ estimate, currency = '', priceTick, instrumentId }: { estimate?: ExitEstimate | null; currency?: string; priceTick?: string | null; instrumentId?: string }) {
  const warning = estimate?.warning
  useToastWhen(warning && (warning === 'ATTACHED_EXIT_ALREADY_CROSSED' ? '현재 호가가 발동가를 지났어요. 체결 직후 조건이 발동할 수 있어요.' : warning), 'info')
  if (!estimate) return null
  const threshold = (value: string) => estimate.mode === 'percent' ? `${value}%` : unitPriceLabel(value, currency, priceTick, instrumentId)
  return <section aria-label="조건 주문 확인"><dl className="terminal-estimate">
    {estimate.stopLoss != null && <div><dt>손절 설정</dt><dd title={estimate.stopLoss}>{threshold(estimate.stopLoss)}</dd></div>}
    {estimate.takeProfit != null && <div><dt>익절 설정</dt><dd title={estimate.takeProfit}>{threshold(estimate.takeProfit)}</dd></div>}
    {([['예상 진입가', estimate.estimatedEntryPrice], ['손절 발동가', estimate.estimatedStopLoss], ['익절 발동가', estimate.estimatedTakeProfit]] as const).map(([label, price]) =>
      price != null && <div key={label}><dt>{label}</dt><dd title={price}>{unitPriceLabel(price, currency, priceTick, instrumentId)}</dd></div>)}
  </dl></section>
}
