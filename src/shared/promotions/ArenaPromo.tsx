import { Link } from 'react-router-dom'
import { arenaPath } from '../../lib/site/page-paths'
import './arena-promo.css'

export function ArenaPromo() {
  return <section className="arena-promo relative flex min-w-0 items-center justify-between gap-6 overflow-hidden text-(--orne-paper) max-md:items-start max-md:justify-center max-md:gap-0" aria-labelledby="arena-promo-title">
    <picture>
      <source media="(max-width: 767px)" srcSet="/assets/arena/human-ai-duel-mobile.webp" type="image/webp" />
      <img className="arena-promo-art absolute top-0 z-[-1] h-full object-cover" src="/assets/arena/human-ai-duel.jpg" alt="" width="1536" height="1024" />
    </picture>
    <div className="arena-promo-copy relative">
      <div className="arena-promo-name flex items-baseline text-(--orne-text-08)"><span>오르네 <b className="arena-brand-word ml-0.75 text-(--orne-text-10)">Arena</b></span><span>월간 모의매매 대회</span></div>
      <h2 id="arena-promo-title">내 투자법은 몇 위일까</h2>
      <p>친구·AI 봇과 겨루고, 전체 참가자 중 내 순위를 확인하세요</p>
    </div>
    <Link className="arena-promo-cta inline-flex shrink-0 items-center justify-center rounded-lg" to={arenaPath}>대회 참가하기</Link>
  </section>
}
