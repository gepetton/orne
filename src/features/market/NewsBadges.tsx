import { Link } from 'react-router-dom'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { etfMarks, tickerMarks } from '../../lib/market/asset-artwork'
import { usePreferences } from '../../lib/preferences-context'
import { marketPath } from '../../lib/site/page-paths'
import { newsKind, type NewsItem } from './market-news'

const look = 'flex-none rounded-[5px] px-1.5 text-[12px] leading-[18px]'
// Only what is urgent is filled.
const kinds = {
  속보: 'bg-(--orne-rise-02) font-semibold text-(--orne-paper)',
  공시: 'bg-(--orne-fall-02)/10 font-medium text-(--orne-text-76) dark:bg-(--orne-fall-01)/18 dark:text-(--orne-fall-01)',
}
/** An article is what most lines are, so only the others say what they are. */
export function KindBadge({ item }: { item: NewsItem }) {
  const kind = newsKind(item)
  return kind !== '뉴스' && <span className={`${look} ${kinds[kind]}`}>{kind}</span>
}

/** In the place of the asset, for a line about the world and no one company. */
export const WorldBadge = () => <span className={`${look} bg-(--board-line) text-foreground`}>해외</span>

/** Grey, so that only an urgent line is filled; the square has the color of the asset's round mark. */
export function AssetBadge({ asset, others = 0 }: { asset: MarketAssetIdentity; others?: number }) {
  const { locale } = usePreferences()
  const mark = tickerMarks[asset.icon] ?? etfMarks[asset.icon]
  return <Link className={`${look} relative z-1 flex max-w-[60%] min-w-0 shrink items-center gap-1 bg-(--board-line) text-foreground underline-offset-2 hover:underline`} to={marketPath(asset.id)}>
    {mark && <i className="size-2 flex-none rounded-[2px] inset-ring inset-ring-(--orne-ink)/15 dark:inset-ring-(--orne-paper)/25" style={{ background: mark.background }} />}
    <span className="truncate">{asset.name[locale]}{others > 0 && ` +${others}`}</span>
  </Link>
}
