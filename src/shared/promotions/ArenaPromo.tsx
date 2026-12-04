import { Link } from 'react-router-dom'
import './arena-promo.css'

export function ArenaPromo({ compact = false }: { compact?: boolean }) {
  return <section className={`arena-promo${compact ? ' is-compact' : ''}`} aria-labelledby="arena-promo-title">
    <picture>
      {!compact && <source media="(max-width: 767px)" srcSet="/assets/arena/human-ai-duel-mobile.webp" type="image/webp" />}
      <img className="arena-promo-art absolute z-[-1] h-full object-cover" src="/assets/arena/human-ai-duel.jpg" alt="" width="1536" height="1024" />
    </picture>
    <div className="arena-promo-copy relative">
      <div className="arena-promo-name flex items-baseline text-(--orne-text-08)"><span>오르네 <b className="arena-brand-word ml-0.75 text-(--orne-text-10)">Arena</b></span><span>월간 모의매매 대회</span></div>
      <h2 id="arena-promo-title">내 투자법은 몇 위일까</h2>
      <p>친구·AI 봇과 겨루고, 전체 참가자 중 내 순위를 확인하세요</p>
    </div>
    <Link className="arena-promo-cta inline-flex shrink-0 items-center justify-center rounded-lg" to="/competitions">{compact ? 'Arena 보기' : '대회 참가하기'}</Link>
  </section>
}
