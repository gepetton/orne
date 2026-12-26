import { Link } from 'react-router-dom'
import { marketPath } from '../../lib/site/page-paths'
import './market-promotions.css'

export function MarketShareBanner() {
  return <Link to={marketPath('demo-sk-hynix')} className="market-share-banner relative isolate flex items-center justify-between gap-1 overflow-hidden text-(--orne-text-90) [text-decoration:none]" aria-label="SK하이닉스 현재가 보기">
    <div className="market-share-copy flex-none">
      <h2>야, 하이닉스 봤어?</h2>
      <p>지인에게도 공유해 보세요</p>
      <strong>현재가 보기 <span aria-hidden="true">›</span></strong>
    </div>
    <img className="market-share-card pointer-events-none block object-contain filter-[drop-shadow(1px_3px_3px_color-mix(in_srgb,var(--orne-accent-70)_16.0784313725%,transparent))]" src="/assets/promotions/hynix-share-card.webp"
      alt="" width="720" height="479" draggable={false} />
  </Link>
}
