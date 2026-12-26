import { InfoPopover } from '../../shared/ui/InfoPopover'
import type { usePortfolioVisibility } from '../../lib/arena/use-portfolio-visibility'
import './participant-popover.css'

/** `rail`: one line across the left column, with the switch at its end. */
export function PortfolioVisibility({ visibility, rail = false }: { visibility: ReturnType<typeof usePortfolioVisibility>; rail?: boolean }) {
  return <div id="positions-visibility" className={`arena-visibility-control ${rail ? '[&_.arena-visibility-actions]:flex [&_.price-guide-trigger]:min-h-9 [&_[role=switch]]:ml-auto [&_[role=switch]]:min-h-9' : 'text-right'}`}>
    <div className="arena-visibility-actions whitespace-nowrap text-(--terminal-muted)">
      <label htmlFor="positions-visibility-toggle">내 포지션 공개</label>
      <InfoPopover label="내 포지션 공개 안내" title="내 포지션 공개" hover iconOnly>
        <p>켜면 이 대회 참가자 순위표에 보유 종목명이 표시됩니다. 보유 수량, 진입 가격, 주문 내역은 비공개입니다.</p>
      </InfoPopover>
      <button id="positions-visibility-toggle" type="button" role="switch" aria-checked={visibility.checked}
        disabled={visibility.disabled} onClick={() => void visibility.toggle()}>
        <span className="portfolio-privacy-switch cursor-pointer items-center" aria-hidden="true"><span /></span>
      </button>
    </div>
    {visibility.error && <p role="alert">{visibility.error} <button type="button" onClick={visibility.retry}>다시 확인</button></p>}
  </div>
}
