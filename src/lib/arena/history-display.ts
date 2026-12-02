import Decimal from 'decimal.js'
import { formatTradeRate } from '../trading-format'

export function hasNoRecords(page: { loading: boolean; error?: string; previous: boolean; items: unknown[] }) {
  return !page.loading && !page.error && !page.previous && page.items.length === 0
}

export function exchangeRateText(rate: string, from: string, to: string, digits = 2) {
  if (from === 'KRW' && to !== 'KRW') {
    const inverse = new Decimal(rate)
    if (!inverse.isPositive() || inverse.isZero()) return '—'
    return `1 ${to} = ${formatTradeRate(new Decimal(1).div(inverse).toFixed(), digits)}원`
  }
  return `1 ${from} = ${formatTradeRate(rate, digits)}${to === 'KRW' ? '원' : ' ' + to}`
}

export function focusHoldingChart(row: HTMLElement) {
  const chart = row.closest('.arena-terminal')?.querySelector<HTMLElement>('[aria-label="선택한 종목 차트"]')
  chart?.focus({ preventScroll: true })
  chart?.scrollIntoView({ block: 'start' })
}
