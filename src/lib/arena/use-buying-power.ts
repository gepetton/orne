import { useCallback, useSyncExternalStore } from 'react'
import { formatTradeMoney } from '../trading-format'
import { tradingPath } from './trading'
import { useArenaRead } from './use-arena'

type BuyingPower = {
  competitionId: string
  reportingCurrency: string
  buyingPowerKrw: string | null
  buyingPowerStatus: string
  buyingPowerReason: string | null
  fxExpiresAt: string | null
  equityKrw: string | null
  equityStatus: string
  equityReason: string | null
}

export function amountLabel(amount: string | null, status: string, reason: string | null, available = false) {
  if (status === 'available' && amount != null && /^-?\d+(\.\d+)?$/.test(amount)) {
    return `${formatTradeMoney(amount, 'KRW', available)}원`
  }
  switch (reason) {
    case 'NOT_FUNDED': return '자금 지급 대기'
    case 'COMPETITION_TRADING_CLOSED': return '거래 종료'
    case 'COMPETITION_NOT_STARTED': return '대회 시작 전'
    case 'SETTLEMENT_PENDING': return '정산 중'
    case 'CURRENT_FX_QUOTE_UNAVAILABLE': return '환율 확인 중'
    case 'CURRENT_VALUATION_UNAVAILABLE': return '평가 시세 확인 중'
    default: return '확인 불가'
  }
}

export function useBuyingPower(id: string | null, revision: number) {
  const query = useArenaRead<BuyingPower>(id ? `${tradingPath(id)}/buying-power` : null, true, revision, false, 15000)
  const summary = query.data
  const expiresAt = summary?.fxExpiresAt
  const subscribeExpiry = useCallback((notify: () => void) => {
    const delay = expiresAt ? Date.parse(expiresAt) - Date.now() : 0
    if (delay <= 0 || !Number.isFinite(delay)) return () => {}
    const timer = setTimeout(notify, delay)
    return () => clearTimeout(timer)
  }, [expiresAt])
  const quoteExpired = useSyncExternalStore(subscribeExpiry,
    () => !!expiresAt && !(Date.parse(expiresAt) > Date.now()))
  if (!summary || summary.competitionId !== id || summary.reportingCurrency !== 'KRW') {
    const label = query.loading ? '—' : '확인 불가'
    return { buyingPowerLabel: label, equityLabel: label, equityKrw: null }
  }
  return {
    buyingPowerLabel: quoteExpired && summary.buyingPowerStatus === 'available'
      ? '환율 확인 중'
      : amountLabel(summary.buyingPowerKrw, summary.buyingPowerStatus, summary.buyingPowerReason, true),
    equityKrw: summary.equityStatus === 'available' && summary.equityKrw != null && /^-?\d+(\.\d+)?$/.test(summary.equityKrw) ? summary.equityKrw : null,
    equityLabel: amountLabel(summary.equityKrw, summary.equityStatus, summary.equityReason),
  }
}
