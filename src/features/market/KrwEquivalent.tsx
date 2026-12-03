import { liveNumber } from '../../lib/market/api'
import { useLiveQuote } from '../../lib/market/state'

export function KrwEquivalent({ id }: { id: string }) {
  const quote = useLiveQuote(id, 'KRW')
  return <span className="market-krw-equivalent numerals inline-flex shrink-0 items-center text-xs leading-normal font-normal tracking-normal whitespace-nowrap text-muted" data-testid="krw-equivalent">
    {quote.value !== null && quote.currency === 'KRW' ? `${liveNumber(quote.value, 0)}원` : <span className="inline-block h-3 w-16 rounded bg-current opacity-10" aria-label="원화 환산 가격 미수신" />}
  </span>
}
