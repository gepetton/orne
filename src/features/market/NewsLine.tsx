import { Link, useLocation } from 'react-router-dom'
import { marketIdOf } from '../../lib/site/page-paths'
import { isNewsOf, isPressArticle, newsWhen, type NewsItem } from './market-news'
import { newsDigest } from './news-digest'
import { AssetBadge, KindBadge, WorldBadge } from './NewsBadges'
import { NewsDialog } from './NewsDialog'
import { useNewsAssets } from './use-news-assets'
import type { useOpenFiling } from './use-open-filing'

const titleLink = 'line-clamp-2 text-[15px] leading-[21px] font-medium text-pretty underline-offset-3 after:absolute after:inset-0 after:rounded-[10px] hover:underline'

/** A title and one line under it; the rest is in the dialog it opens, or at the newspaper. `about`: the asset the page is about, which the line need not name. */
export function NewsLine({ item, filing, about }: { item: NewsItem; filing: string; about?: string }) {
  const { assetOf, othersOf } = useNewsAssets(), asset = assetOf(item)
  const press = isPressArticle(item)
  const { title } = newsDigest(item, about ? isNewsOf(item, about) : asset !== undefined)
  return <li className="relative min-w-0 rounded-[10px] px-2 py-2 hover:bg-(--board-hover)">
    {press ? <a className={titleLink} href={item.url} target="_blank" rel="noopener" title={item.originalTitle}>{title}{item.originalTitle && <span className="sr-only" lang="en"> {item.originalTitle}</span>}<span className="sr-only"> 새 탭에서 열림</span></a>
      : <Link className={titleLink} to={{ search: filing }} state={{ preserveScroll: true, filing: true, line: item }}>{title}</Link>}
    <p className="mt-1.5 flex items-center gap-1.5 text-[12px] leading-[18px] whitespace-nowrap text-muted">
      <KindBadge item={item} />{asset && !about && <AssetBadge asset={asset} others={othersOf(item)} />}{!asset && item.topic === 'world' && <WorldBadge />}
      {item.kind === 'news' && <span className="max-w-[50%] flex-none truncate">{item.publisher}</span>}{item.titleTranslated && <span className="flex-none">AI 번역</span>}
      <time className="numerals ml-0.5 flex-none" dateTime={item.publishedAt ?? item.publishedOn}>{newsWhen(item)}</time>{press && <span aria-hidden="true">↗︎</span>}</p>
  </li>
}

/** The line the address names, over the page. The line it was opened from may be in another list than `items`. */
export function OpenFiling({ filing, items, about }: { filing: ReturnType<typeof useOpenFiling>; items: readonly NewsItem[]; about?: string }) {
  const { state, pathname } = useLocation(), opened = (state as { line?: NewsItem } | null)?.line
  const line = items.find(item => item.id === filing.id) ?? (opened?.id === filing.id ? opened : undefined)
  return filing.id && (line || /^[\da-f-]{36}$/i.test(filing.id)) ? <NewsDialog key={filing.id} id={filing.id} line={line} about={about ?? marketIdOf(pathname)} onClose={filing.close} /> : null
}
