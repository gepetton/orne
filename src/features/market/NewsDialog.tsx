import { Fragment } from 'react'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { AiSummary } from './AiSummary'
import { readableWon, useFiling, type Filing } from './market-filing'
import { isPressArticle, newsMoment, type NewsItem } from './market-news'
import { newsDigest } from './news-digest'
import { NewsArticle } from './NewsArticle'
import { AssetBadge, KindBadge } from './NewsBadges'
import { useNewsAssets } from './use-news-assets'

// The last unit a name gives is the one of its value: `금액(원) 보통주식` is in won, `금액(원) 비율(%)` is not.
const inWon = (label: string) => label.match(/\((?:[천백십만억조]*원|[\d천백만]*주|%|배|USD|달러)\)/g)?.at(-1) === '(원)'
// Longer than this a value is something to read, not a figure.
const figureLength = 24, cellLength = 120
/** The server joins the levels of a name with a dot; here a gap parts them. */
function Name({ label }: { label: string }) {
  return label.split(' · ').map((part, index) => <Fragment key={index}>{index > 0 && ' '}<span className={index ? 'ml-1' : undefined}>{part}</span></Fragment>)
}
/** `won`: the label of the value, or of its group, says it is an amount of won. */
function Value({ value, won }: { value: string; won: boolean }) {
  const readable = won ? readableWon(value) : null
  if (!readable) return value
  return <span className="flex flex-wrap items-baseline gap-x-2">{value}<small className="text-[13px] leading-5 font-normal whitespace-nowrap text-muted">{readable}</small></span>
}
function Row({ label, value, group }: { label: string; value: string; group?: string }) {
  const inset = group === undefined ? '' : 'pl-3', long = value.length > cellLength
  return <div className={`grid border-t border-b-0 border-(--board-line) py-2 text-[14px] ${long ? 'gap-1' : 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4'}`}>
    <dt className={`text-muted ${inset}`}><Name label={label} /></dt>
    <dd className={`numerals m-0 whitespace-pre-line ${long ? inset : ''}`}><Value value={value} won={inWon(`${group ?? ''} ${label}`)} /></dd>
  </div>
}

/** What a company filed, in its own words. */
function FilingText({ filing, item, aiSummary }: { filing: Filing | null | undefined; item?: NewsItem; aiSummary?: readonly string[] }) {
  return <div className="min-h-32 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-6 pb-6 text-[14px] leading-[22px] wrap-anywhere md:px-8 md:pb-8" aria-busy={filing === undefined}>
    <AiSummary lines={aiSummary} />
    {filing === null && <p role="alert">내용을 불러오지 못했습니다</p>}
    {filing && filing.highlights.length > 0 && <dl className="m-0 mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-6 gap-y-4 rounded-[10px] bg-(--ob-feature-well) p-4">
      {filing.highlights.map(({ label, value }, index) => { const long = value.length > figureLength || value.includes('\n'), figure = !long && /^-?\d/.test(value); return <div key={index} className={`block border-0 p-0 ${long ? 'col-span-full' : ''}`}>
        <dt className="text-[13px] leading-5 text-muted"><Name label={label} /></dt>
        <dd className={`numerals m-0 whitespace-pre-line ${figure ? 'text-[20px] leading-7 font-semibold' : 'text-[15px] leading-6'}`}><Value value={value} won={inWon(label)} /></dd>
      </div> })}
    </dl>}
    {filing?.blocks.map((block, index) => <Fragment key={index}>
      {block.type === 'row' && <dl className="m-0"><Row label={block.label} value={block.value} /></dl>}
      {block.type === 'group' && <section><h3 className="border-t border-(--board-line) py-2 text-[14px] leading-[22px] font-medium tracking-normal"><Name label={block.label} /></h3>
        <dl className="m-0">{block.rows.map((row, place) => <Row key={place} label={row.label} value={row.value} group={block.label} />)}</dl></section>}
      {block.type === 'table' && <div className="my-3 overflow-x-auto overscroll-x-contain" tabIndex={0} role="group" aria-label="표"><table className="numerals w-full border-collapse text-left text-[13px] leading-5">
        {block.head.length > 0 && <thead><tr>{block.head.map((cell, place) => <th key={place} scope="col" className="min-w-24 border-b border-(--board-line) bg-(--ob-feature-well) px-2.5 py-2 font-medium whitespace-pre-line">{cell}</th>)}</tr></thead>}
        <tbody>{block.rows.map((row, line) => <tr key={line}>{row.map((cell, place) => <td key={place} className="min-w-24 border-b border-(--board-line) px-2.5 py-2 whitespace-pre-line">{cell}</td>)}</tr>)}</tbody>
      </table></div>}
      {block.type === 'text' && <p className="border-t border-(--board-line) py-2 whitespace-pre-line">{block.text}</p>}
    </Fragment>)}
    {filing?.truncated && <p className="border-t border-(--board-line) py-2 text-muted">이하 생략</p>}
    {filing !== undefined && item && <a className="mt-4 inline-block font-medium underline underline-offset-3" href={item.url} target="_blank" rel="noopener noreferrer">{item.publisher} 원문</a>}
  </div>
}

/** One line of the news over the page. The line it was opened from gives the title before the text arrives, and all there is when the server has no text. `about`: the asset the page is about. */
export function NewsDialog({ id, line, about, onClose }: { id: string; line?: NewsItem; about?: string; onClose: () => void }) {
  const { assetOf, othersOf } = useNewsAssets()
  const bare = line !== undefined && !line.hasBody
  const filing = useFiling(bare ? undefined : id)
  const item = filing?.item ?? line
  // The list is read again every minute, a filing only once.
  const aiSummary = line?.aiSummary ?? filing?.item.aiSummary
  const article = bare || filing?.bare ? item : undefined
  const asset = item && !article && assetOf(item)
  // An address may name an article of a newspaper, which has no dialog; until the answer says what it names, nothing opens.
  if (item ? isPressArticle(item) : filing === undefined) return null
  return <FeatureDialog title={article ? newsDigest(article, false).title : item?.title ?? '뉴스'} onClose={onClose} className={`w-[620px] flex-col overflow-hidden border-(--board-line) bg-(--ob-feature-card) text-foreground open:flex md:w-[760px] md:[&>header]:px-8 md:[&>header]:pt-8 md:[&>header_h2]:text-[24px] ${article?.summary ? 'md:min-h-[min(440px,calc(100dvh-40px))]' : ''}`}>
    {item && <div className="flex flex-none items-center gap-1.5 px-6 pt-2 pb-4 text-[13px] leading-5 text-muted md:px-8 md:pb-6">
      <KindBadge item={item} />{asset && <AssetBadge asset={asset} others={othersOf(item)} />}
      {article?.kind === 'news' && <span className="min-w-0 truncate">{article.publisher}</span>}
      <time className={`numerals flex-none ${article?.kind === 'news' ? '' : 'ml-0.5'}`} dateTime={article?.publishedAt ?? item.publishedOn}>{article ? newsMoment(article) : item.publishedOn.replaceAll('-', '.')}</time>
    </div>}
    {article ? <NewsArticle item={{ ...article, aiSummary }} about={about} /> : <FilingText filing={filing} item={item} aiSummary={aiSummary} />}
  </FeatureDialog>
}
