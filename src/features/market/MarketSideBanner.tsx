import { useState } from 'react'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import { ArenaPromo } from '../../shared/promotions/ArenaPromo'
import { MarketShareBanner } from '../../shared/promotions/MarketShareBanner'
import './market-side-banner.css'

/** Our own banners in a 300×250 place. They turn only when asked. */
export function MarketSideBanner() {
  const arena = useSiteFeatures().arena
  const [share, setShare] = useState(false)
  return <div className="market-side-banner relative h-[250px] min-w-[300px] flex-none max-[1380px]:in-data-chat:h-auto max-[1380px]:in-data-chat:w-[300px]">
    {arena && !share ? <ArenaPromo compact /> : <MarketShareBanner />}
    {arena && <div className="absolute right-2.5 bottom-1.5 flex" role="group" aria-label="마켓 배너">{['Arena 배너', '하이닉스 공유 배너'].map((label, index) => <button key={label} type="button" className="group grid size-6 place-items-center rounded-full" aria-label={label} aria-pressed={share === (index === 1)} onClick={() => setShare(index === 1)}><i className="size-[7px] rounded-full bg-(--orne-surface-45)/45 shadow-[0_0_0_1px_color-mix(in_srgb,var(--orne-paper)_55%,transparent)] group-aria-pressed:bg-(--orne-paper) group-aria-pressed:shadow-[0_0_0_1px_color-mix(in_srgb,var(--orne-surface-45)_45%,transparent)]" /></button>)}</div>}
  </div>
}
