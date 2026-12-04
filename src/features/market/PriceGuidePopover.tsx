import type { ReactNode } from 'react'
import { InfoPopover } from '../../shared/ui/InfoPopover'
import { Link } from 'react-router-dom'
import { priceGuideSummary, priceSourcesPath, priceSourcesTitle, type PriceGuideDetails } from '../../lib/policy-content'

export function PriceGuidePopover({ className = '', details, chartNote, children }: { className?: string; details?: PriceGuideDetails; chartNote?: string; children?: ReactNode }) {
  return <InfoPopover label="가격 안내" title="추정가 안내" className={className}>{(open, close) => <>
    <div className="price-guide-popover-content wrap-anywhere">
      {priceGuideSummary.map(line => <p key={line}>{line}</p>)}
      {chartNote && <p>{chartNote}</p>}
    </div>
    {open && children}
    <Link className="price-guide-popover-link mt-3 [text-decoration:none]" to={priceSourcesPath} state={details ? { priceGuideDetails: details } : null} onClick={close}>
      <span className="price-guide-popover-label underline-offset-[3px] [text-decoration:underline]">{priceSourcesTitle}</span> <span aria-hidden="true">→</span>
    </Link>
  </>}</InfoPopover>
}
