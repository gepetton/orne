import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { MarketShareBanner } from '../../shared/promotions/MarketShareBanner'

export function ArenaActivityTabs({ holdingsLabel, children, orders, performance, visibilityControl }: {
  holdingsLabel: string
  children: ReactNode
  orders: ReactNode
  visibilityControl: ReactNode
  /** Left out on a phone, where the account card above already shows it. */
  performance?: ReactNode
}) {
  const id = useId()
  const [active, setActive] = useState(0)
  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    let next: number
    switch (event.key) {
      case 'Home': next = 0; break
      case 'End': next = 1; break
      case 'ArrowLeft':
      case 'ArrowRight': next = 1 - active; break
      default: return
    }
    event.preventDefault()
    setActive(next)
    document.getElementById(`${id}-tab-${next}`)?.focus()
  }
  return <div className="personal-activity arena-activity-layout grid gap-5 lg:items-start lg:gap-6">
    <div className="min-w-0">
      <div className="arena-activity-header">
        <div className="activity-tabbar" role="tablist" aria-label="거래 내역 종류">
          {[holdingsLabel, '주문 내역'].map((label, index) => <button key={label} id={`${id}-tab-${index}`}
            type="button" role="tab" aria-selected={index === active} tabIndex={index === active ? 0 : -1}
            aria-controls={`${id}-panel-${index}`} onClick={() => setActive(index)} onKeyDown={navigate}>{label}</button>)}
        </div>
        {visibilityControl}
      </div>
      {[children, orders].map((content, index) => <div key={index} id={`${id}-panel-${index}`} role="tabpanel"
        aria-labelledby={`${id}-tab-${index}`} hidden={index !== active} tabIndex={0}>{index === active && <ErrorBoundary message={`${index === 0 ? holdingsLabel : '주문 내역'}을 표시할 수 없습니다.`}>{content}</ErrorBoundary>}</div>)}
    </div>
    {performance && <aside aria-label="내 성과">
      <h2 className="arena-activity-heading flex min-h-14 items-center">내 성과</h2>
      <ErrorBoundary message="성과를 표시할 수 없습니다.">{performance}</ErrorBoundary>
      <div className="arena-activity-promo hidden lg:block"><MarketShareBanner /></div>
    </aside>}
  </div>
}
