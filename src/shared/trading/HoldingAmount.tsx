import { formatTradeMoney, formatTradeQuantity, formatTradeRate, formatTradeUnitPrice } from '../../lib/trading-format'
import { currencyLabel } from '../../lib/currency'

type AmountProps = {
  value?: string | null; unit: string; profit?: boolean; showRawValue?: boolean
  priceTick?: string | null; quantityStep?: string | null
}

const quantityUnits = ['주', '계약', '온스', '파운드']

export function CompactAmount({ value, unit, profit = unit === '%', priceTick, quantityStep, showRawValue = true }: AmountProps) {
  if (value == null) return <span className="activity-missing text-(--terminal-muted)">—</span>
  let text: string
  if (unit === '%') text = formatTradeRate(value)
  else if (quantityStep !== undefined || quantityUnits.includes(unit)) text = formatTradeQuantity(value, quantityStep)
  else if (priceTick !== undefined) text = formatTradeUnitPrice(value, unit, priceTick)
  else text = formatTradeMoney(value, unit)
  const direction = profit && /[1-9]/.test(text) ? text.startsWith('-') ? 'down' : 'up' : undefined
  const label = currencyLabel(unit)
  const usdSign = text.startsWith('-') ? '-' : direction === 'up' ? '+' : ''
  return <span className="activity-amount" data-direction={direction} title={showRawValue ? value : undefined}>
    {unit === 'USD' ? `${usdSign}$${text.replace(/^-/, '')}` : `${direction === 'up' ? '+' : ''}${text}${['KRW', '%', '', ...quantityUnits].includes(unit) ? label : ` ${label}`}`}
  </span>
}
