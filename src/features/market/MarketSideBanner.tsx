import { useState } from 'react'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import { ArenaPromo } from '../../shared/promotions/ArenaPromo'
import { MarketShareBanner } from '../../shared/promotions/MarketShareBanner'

/** Our own banners in a 300×250 place. They turn only when asked. */
export function MarketSideBanner() {
  const arena = useSiteFeatures().arena
  const [share, setShare] = useState(false)
  return <div className="market-side-banner">
    {arena && !share ? <ArenaPromo compact /> : <MarketShareBanner />}
    {arena && <div role="group" aria-label="마켓 배너">{['Arena 배너', '하이닉스 공유 배너'].map((label, index) => <button key={label} type="button" aria-label={label} aria-pressed={share === (index === 1)} onClick={() => setShare(index === 1)}><i /></button>)}</div>}
  </div>
}
