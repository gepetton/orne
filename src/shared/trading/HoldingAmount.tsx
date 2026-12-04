import { formatTradeMoney, formatTradeQuantity, formatTradeRate, formatTradeUnitPrice } from '../../lib/trading-format'
import { currencyLabel } from '../../lib/currency'
import { marketBinding } from '../../lib/market/api'
import { useLiveQuote } from '../../lib/market/state'

type AmountProps = {
  value?: string | null; unit: string; profit?: boolean; showRawValue?: boolean
  priceTick?: string | null; quantityStep?: string | null
}

export function CompactAmount({ value, unit, profit = unit === '%', priceTick, quantityStep, showRawValue = true }: AmountProps) {
  if (value == null) return <span className="activity-missing text-(--terminal-muted)">—</span>
  let text: string
  if (unit === '%') text = formatTradeRate(value)
  else if (quantityStep !== undefined || unit === '주' || unit === '계약') text = formatTradeQuantity(value, quantityStep)
  else if (priceTick !== undefined) text = formatTradeUnitPrice(value, unit, priceTick)
  else text = formatTradeMoney(value, unit)
  const direction = profit && /[1-9]/.test(text) ? text.startsWith('-') ? 'down' : 'up' : undefined
  const label = currencyLabel(unit)
  const usdSign = text.startsWith('-') ? '-' : direction === 'up' ? '+' : ''
  return <span className="activity-amount" data-direction={direction} title={showRawValue ? value : undefined}>
    {unit === 'USD' ? `${usdSign}$${text.replace(/^-/, '')}` : `${direction === 'up' ? '+' : ''}${text}${['KRW', '%', '주', '계약', ''].includes(unit) ? label : ` ${label}`}`}
  </span>
}
export function HoldingQuote({ instrumentId, currency, priceTick }: { instrumentId: string; currency: string; priceTick?: string | null }) {
  const krw = currency === 'KRW' && marketBinding(instrumentId)?.currency === 'USD'
  const quote = useLiveQuote(instrumentId, krw ? 'KRW' : undefined)
  return <CompactAmount value={quote.currency === currency ? quote.value : null} unit={currency} priceTick={priceTick ?? null} showRawValue={false} />
}

