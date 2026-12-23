import { useNavigate } from 'react-router-dom'

export function MarketDetailBack({ onBack }: { onBack?: () => void }) {
  const navigate = useNavigate()
  function goBack() {
    if (onBack) { onBack(); return }
    if (window.history.state?.idx > 0) void navigate(-1)
    else void navigate('/', { replace: true })
  }
  return <button type="button" className="market-detail-back" onClick={goBack} aria-label="뒤로가기">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m14.5 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </button>
}
