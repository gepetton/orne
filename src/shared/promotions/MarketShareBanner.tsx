import { Link } from 'react-router-dom'
import '../../features/market/market-promotions.css'

export function MarketShareBanner() {
  return <Link to="/markets/demo-sk-hynix" className="market-share-banner" aria-label="SK하이닉스 현재가 보기">
    <div className="market-share-copy">
      <h2>야, 하이닉스 봤어?</h2>
      <p>지인에게도 공유해 보세요</p>
      <strong>현재가 보기 <span aria-hidden="true">›</span></strong>
    </div>
    <img className="market-share-card" src="/assets/promotions/hynix-share-card.webp"
      alt="" width="720" height="479" draggable={false} />
  </Link>
}
