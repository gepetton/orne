import { formatTradeMoney, formatTradeQuantity, formatTradeRate, formatTradeUnitPrice } from '../../lib/trading-format'
import { currencyLabel } from '../../lib/currency'

export type AmountFormat = { value: string; unit: string; profit?: boolean; priceTick?: string | null; quantityStep?: string | null }
const quantityUnits = ['주', '계약', '온스', '파운드']

export function amountText({ value, unit, profit = unit === '%', priceTick, quantityStep }: AmountFormat): { text: string; direction?: 'up' | 'down' } {
  let text: string
  if (unit === '%') text = formatTradeRate(value)
  else if (quantityStep !== undefined || quantityUnits.includes(unit)) text = formatTradeQuantity(value, quantityStep)
  else if (priceTick !== undefined) text = formatTradeUnitPrice(value, unit, priceTick)
  else text = formatTradeMoney(value, unit)
  const direction = profit && /[1-9]/.test(text) ? text.startsWith('-') ? 'down' : 'up' : undefined
  const label = currencyLabel(unit)
  const usdSign = text.startsWith('-') ? '-' : direction === 'up' ? '+' : ''
  return { direction, text: unit === 'USD' ? `${usdSign}$${text.replace(/^-/, '')}` : `${direction === 'up' ? '+' : ''}${text}${['KRW', '%', '', ...quantityUnits].includes(unit) ? label : ` ${label}`}` }
}
