import { Link } from 'react-router-dom'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { currencyLabel } from '../../lib/currency'
import { liveChange, marketPriceDecimals } from '../../lib/market/api'
import { useHeldQuote } from '../../lib/market/held-quotes'
import { usePreferences } from '../../lib/preferences-context'
import { marketPath } from '../../lib/site/page-paths'
import { AnimatedMarketPrice } from './AnimatedMarketPrice'
import { isSameAsset, type NewsItem } from './market-news'
import { newsDigest } from './news-digest'
import { useNewsAssets } from './use-news-assets'

const mostRelated = 3

function Related({ asset }: { asset: MarketAssetIdentity }) {
  const { locale } = usePreferences()
  const quote = useHeldQuote(asset.id)
  const change = quote && (quote.displayChange === undefined ? quote.percent : quote.displayChange)
  const text = change == null ? '' : liveChange(change, quote?.changeUnit ?? '%')
  return <li><Link className="flex min-h-11 items-center gap-3 rounded-[8px] px-3 text-[14px] leading-5 hover:bg-foreground/5" to={marketPath(asset.id)}>
    <span className="min-w-0 flex-1 truncate font-medium">{asset.name[locale]}</span>
    {quote?.value != null && <span className="numerals flex-none font-semibold">{quote.currency === 'USD' && '$'}<AnimatedMarketPrice key={quote.currency} value={quote.value} decimals={marketPriceDecimals(asset.id, quote.currency)} />{quote.currency !== 'USD' && currencyLabel(quote.currency)}</span>}
    {text && <span className={`numerals min-w-14 flex-none text-right ${quote?.neutral ? '' : text.startsWith('+') ? 'text-market-up' : text.startsWith('-') ? 'text-market-down' : ''}`}>{text}</span>}
  </Link></li>
}

/** What there is of a line whose text the server does not have: the source's own summary as it came, the assets it is about, and the way to the original. */
export function NewsArticle({ item, about }: { item: NewsItem; about?: string }) {
  const { original } = newsDigest(item, false)
  const related = useNewsAssets().allOf(item).filter(asset => !about || !isSameAsset(asset.id, about)).slice(0, mostRelated)
  return <div className="flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-6 pb-6 wrap-anywhere">
    {original && <p className="mb-4 text-[14px] leading-[22px] text-muted" lang="en">{original}</p>}
    {item.summary && <p className="mb-5 text-[15px] leading-[25px] whitespace-pre-line">{item.summary}</p>}
    {related.length > 0 && <ul className="mb-4 rounded-[10px] bg-(--ob-feature-well) p-1" aria-label="관련 종목">{related.map(asset => <Related key={asset.id} asset={asset} />)}</ul>}
    <a className="flex min-h-11 items-center justify-center rounded-[10px] bg-foreground/6 px-4 text-[14px] font-semibold hover:bg-foreground/10" href={item.url} target="_blank" rel="noopener noreferrer">{item.kind === 'news' ? '원문 기사 보기' : `${item.publisher} 원문`}</a>
  </div>
}
