import { useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

export type OrderSide = 'buy' | 'sell'

const phone = () => window.matchMedia('(max-width: 767px)')
function subscribePhone(listener: () => void) {
  const query = phone()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
export function usePhoneLayout() {
  return useSyncExternalStore(subscribePhone, () => phone().matches, () => false)
}

/** On a phone the list is home and `?market=` opens one instrument, so the browser back returns to the list. */
export function useMobileMarket() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const opened = (location.state as { tradingDetail?: boolean } | null)?.tradingDetail === true
  return {
    market: params.get('market'),
    open(marketId: string) { setParams(next => { next.set('market', marketId); return next }, { state: { tradingDetail: true } }) },
    close() {
      if (opened) void navigate(-1)
      else setParams(next => { next.delete('market'); return next }, { replace: true })
    },
  }
}
