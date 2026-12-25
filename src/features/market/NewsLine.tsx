import { Link } from 'react-router-dom'
import { marketAsset } from '../../lib/detail-assets'
import { useServedEquities } from '../../lib/market/served-equities'
import { isNewsOf, newsAssetId, newsWhen, type NewsItem } from './market-news'
import { MarketNewsFiling } from './MarketNewsFiling'
import { newsDigest } from './news-digest'
import { AssetBadge, KindBadge } from './NewsBadges'
import type { useOpenFiling } from './use-open-filing'

function useNewsAssets() {
  const { equities } = useServedEquities()
  const assetOf = ({ assetId }: Pick<NewsItem, 'assetId'>) => {
    const id = newsAssetId(assetId, equities.map(equity => equity.id))
    return id ? marketAsset(id) : undefined
  }
  /** How many more assets with a page the line is about. */
  const othersOf = (item: NewsItem) => (item.assetIds ?? []).filter(assetId => assetId !== item.assetId && assetOf({ assetId })).length
  return { assetOf, othersOf }
}

const titleLook = 'line-clamp-2 text-[15px] leading-[21px] font-semibold text-pretty underline-offset-3 after:absolute after:inset-0 hover:underline'
/** `about`: the asset the page is about, which the line need not name. */
export function NewsLine({ item, filing, about }: { item: NewsItem; filing: string; about?: string }) {
  const { assetOf, othersOf } = useNewsAssets(), asset = assetOf(item)
  const { title, detail } = newsDigest(item, about ? isNewsOf(item, about) : asset !== undefined)
  return <li className="relative border-(--board-line) px-3 py-2 not-first:border-t hover:bg-(--board-hover)">
    {item.hasBody ? <Link className={titleLook} to={{ search: filing }} state={{ preserveScroll: true, filing: true }}>{title}</Link>
      : <a className={titleLook} href={item.url} target="_blank" rel="noopener noreferrer">{title}</a>}
    {detail && <p className="mt-0.5 truncate text-[13px] leading-[19px] text-muted">{detail}</p>}
    <p className="mt-1.5 flex items-center gap-1.5 text-[13px] leading-[18px] whitespace-nowrap text-muted">
      <KindBadge item={item} />{asset && !about && <AssetBadge asset={asset} others={othersOf(item)} />}
      <time className="numerals ml-0.5" dateTime={item.publishedAt ?? item.publishedOn}>{newsWhen(item)}</time></p>
  </li>
}

/** The filing the address names, over the page. */
export function OpenFiling({ filing, items }: { filing: ReturnType<typeof useOpenFiling>; items: readonly NewsItem[] }) {
  const assets = useNewsAssets(), line = items.find(item => item.id === filing.id)
  return filing.id && (line || /^[\da-f-]{36}$/i.test(filing.id)) ? <MarketNewsFiling key={filing.id} id={filing.id} line={line} {...assets} onClose={filing.close} /> : null
}
