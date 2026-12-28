import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { marketBinding } from '../../lib/market/api'
import { MarketRateLimitError, marketGet } from '../../lib/market/http'
import { siteSwitch, watchSiteStatus } from '../../lib/site/shared-status'
import { boardAssetIds } from './board-groups'
import { rowsOf, withFilingExamples, type FilingRow } from './market-filing'

/** `hasBody`: the server also has what it says, at `/news/<id>`, and `highlights` are the values that matter most in it. `publishedOn` is the day it came out. `publishedAt` is its time when that is known; `seenAt` is when we first had the line. `topic`: what an article about no one company is about. `summary` is the source's own; `aiSummary` are the lines a model made of the original. `titleTranslated`: a model put the title into Korean, and `originalTitle` is what the newspaper wrote. */
export type NewsItem = { id: string; kind: string; source?: string; title: string; publisher: string; url: string; publishedOn: string; seenAt: string; publishedAt?: string | null; assetId?: string | null; assetIds?: readonly string[]; hasBody?: boolean; highlights?: readonly FilingRow[]; topic?: string; summary?: string; aiSummary?: readonly string[]; originalTitle?: string; titleTranslated?: boolean }
/** The lines read past the first page. `load` answers whether it brought another page. */
export type OlderNews = { ids: ReadonlySet<string>; more: boolean; load: () => Promise<boolean> }
/** `read`: the lines are the server's answer, even when there are none. */
type News = { open: boolean; read: boolean; items: readonly NewsItem[]; older: OlderNews }

// Coming back to the market soon does not read the lines again.
const rejoinMs = 50_000
const openKey = 'orne:news-open'
const wasOpen = () => { try { return localStorage.getItem(openKey) === '1' } catch { return false } }
const olderPauseMs = 15_000
// DEVELOPMENT ONLY. A page opened with ?news=sample shows the kept lines in place of the server's until it is loaded again.
const sample = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test' && new URLSearchParams(window.location.search).get('news') === 'sample' ? () => import('./news-sample') : null

// The server calls an asset by its symbol, except these.
const serverNames: Record<string, string> = { SAMSUNG: 'samsung-binance', ANT: 'anthropic' }
const serverName = (id: string) => {
  const symbol = marketBinding(id)?.symbol.split('/')[0] ?? ''
  return serverNames[symbol] ?? symbol.toLowerCase()
}
/** Whether a line is first of all about this asset. */
export const isNewsOf = (item: NewsItem, id: string) => item.assetId === serverName(id)
/** The trading screens may call the same asset by another id. */
export const isSameAsset = (id: string, other: string) => id === other || serverName(id) !== '' && serverName(id) === serverName(other)
/** The page of the asset a line is about: one on the board, or a Korean stock the server serves now. */
export function newsAssetId(assetId: string | null | undefined, servedIds: readonly string[]) {
  return assetId ? [...boardAssetIds, ...servedIds].find(id => serverName(id) === assetId) : undefined
}

const seoulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })
const seoulTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** The day a line came out, and its time in Korea only when the source gives one. When we first saw it is not when it came out. */
export function newsWhen(item: NewsItem) {
  const at = item.publishedAt ? new Date(item.publishedAt) : null
  const day = at ? seoulDate.format(at) : item.publishedOn
  return `${day === seoulDate.format(new Date()) ? '오늘' : day.slice(5).replace('-', '.')}${at ? ` ${seoulTime.format(at)}` : ''}`
}
/** The same with the whole date. */
export const newsMoment = ({ publishedAt, publishedOn }: NewsItem) => publishedAt ? `${seoulDate.format(new Date(publishedAt))} ${seoulTime.format(new Date(publishedAt))}`.replaceAll('-', '.') : publishedOn.replaceAll('-', '.')
/** What a line is: a statement of the central bank, an article of the press, or what a company filed. */
export const newsKind = (item: NewsItem) => item.source === 'fed-press' ? '속보' : item.kind === 'news' ? '뉴스' : '공시'
/** What the central bank announces and the press writes, apart from what companies file. */
export const isNewsFlash = (item: NewsItem) => item.kind === 'news' || item.source === 'fed-press'
/** An article of a newspaper: we have its title and address only, so its line leads straight to the newspaper. */
export const isPressArticle = (item: NewsItem) => item.source === 'gdelt' || item.source === 'gdelt-en'

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
function webAddress(value: unknown) {
  if (!text(value)) return false
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}
function aiLines(value: unknown) {
  const lines = (value as { lines?: unknown } | null | undefined)?.lines
  const said = Array.isArray(lines) ? lines.filter(text).map(line => line.trim()).slice(0, 3) : []
  return said.length ? said : undefined
}
/** Only complete lines that lead to a web page; anything else is left out. */
export function readNews(reply: unknown): NewsItem[] {
  const items = (reply as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) throw new Error('NEWS_REPLY_INVALID')
  return items.flatMap((item: Partial<Omit<NewsItem, 'source' | 'aiSummary' | 'titleTranslated'>> & { source?: { id?: unknown } | null; aiSummary?: unknown; titleTranslation?: unknown } | null) => {
    if (!item || !text(item.title) || !text(item.publisher) || !text(item.kind) || !text(item.url) || !webAddress(item.url) || !text(item.seenAt) || !Number.isFinite(Date.parse(item.seenAt))) return []
    const publishedAt = text(item.publishedAt) && Number.isFinite(Date.parse(item.publishedAt)) ? item.publishedAt : null
    const publishedOn = text(item.publishedOn) && /^\d{4}-\d{2}-\d{2}$/.test(item.publishedOn) && Number.isFinite(Date.parse(item.publishedOn)) ? item.publishedOn : seoulDate.format(new Date(publishedAt ?? item.seenAt))
    return [{ id: text(item.id) ? item.id : item.url, kind: item.kind, source: text(item.source?.id) ? item.source.id : undefined, title: item.title, publisher: item.publisher, url: item.url, publishedOn, seenAt: item.seenAt, publishedAt, assetId: item.assetId, assetIds: Array.isArray(item.assetIds) ? item.assetIds.filter(text) : [], hasBody: typeof item.hasBody === 'boolean' ? item.hasBody && text(item.id) : undefined, highlights: Array.isArray(item.highlights) ? rowsOf(item.highlights) : undefined, topic: text(item.topic) ? item.topic : undefined, summary: text(item.summary) ? item.summary.trim() : undefined, aiSummary: aiLines(item.aiSummary), originalTitle: text(item.originalTitle) ? item.originalTitle.trim() : undefined, titleTranslated: typeof item.titleTranslation === 'object' && item.titleTranslation !== null }]
  })
}
async function readPage({ before, kind, assetId }: { before?: string; kind?: string; assetId?: string }, signal = new AbortController().signal) {
  const query = new URLSearchParams({ limit: '30', ...(before !== undefined && { before }), ...(kind !== undefined && { kind }), ...(assetId !== undefined && { assetId }) })
  const reply = sample ? (await sample()).sampleReply(query) : await marketGet<unknown>(`/news?${query}`, signal)
  const next = (reply as { nextBefore?: unknown } | null)?.nextBefore
  return { items: await withFilingExamples(readNews(reply)), next: text(next) ? next : null }
}
/** The server's order: the day it came out, then when it was first seen. */
const isAfter = (item: NewsItem, last: NewsItem) => item.publishedOn < last.publishedOn || (item.publishedOn === last.publishedOn && Date.parse(item.seenAt) <= Date.parse(last.seenAt))
/** The operator's switch, on a server that has news at all. */
function newsOpen(status: unknown) {
  if (sample) return true
  const { features, capabilities } = (status ?? {}) as { features?: Record<string, unknown> | null; capabilities?: Record<string, unknown> | null }
  return features?.news === true && capabilities?.news === 1
}

/** One list of the server with the pages read so far: every line, or those of one kind. */
function newsFeed(kind?: 'disclosure') {
  const noOlder: OlderNews = { ids: new Set(), more: false, load: loadOlder }
  // The last visit's answer keeps the column's place until the first reply, so the page is laid out once.
  let news: News = { open: kind === undefined && wasOpen(), read: false, items: [], older: noOlder }
  // Where the page after the last line starts, as the server wrote it.
  let cursor: string | null = null
  let readingOlder = false
  let olderAt = -Infinity
  let readAt = -Infinity
  let reading = false
  const listeners = new Set<() => void>()

  function publish(next: News) {
    news = next
    if (kind === undefined) try { if (next.open) localStorage.setItem(openKey, '1'); else localStorage.removeItem(openKey) } catch { /* Only the first layout depends on it. */ }
    listeners.forEach(listener => listener())
  }
  function close() {
    cursor = null
    publish({ open: false, read: false, items: [], older: noOlder })
  }
  /** The first page as it is now, then the lines already read that come after it. */
  function renew({ items, next }: Awaited<ReturnType<typeof readPage>>) {
    const fresh = new Set(items.map(item => item.id)), last = items.at(-1)
    // Without a line in common the pages no longer meet, so the reading starts over.
    const rest = last && next !== null && news.items.some(item => fresh.has(item.id)) ? news.items.filter(item => !fresh.has(item.id) && isAfter(item, last)) : []
    if (!rest.length) cursor = next
    const ids = rest.length ? news.older.ids : noOlder.ids
    publish({ open: true, read: true, items: [...items, ...rest], older: { ids, more: cursor !== null, load: loadOlder } })
  }
  async function loadOlder() {
    const before = cursor
    if (before === null || readingOlder || Date.now() < olderAt) return false
    readingOlder = true
    try {
      const { items, next } = await readPage({ before, kind })
      // The first page started the reading over meanwhile.
      if (cursor !== before) return false
      cursor = next === before ? null : next
      const have = new Set(news.items.map(item => item.id)), added = items.filter(item => !have.has(item.id))
      publish({ ...news, items: [...news.items, ...added], older: { ids: new Set([...news.older.ids, ...added.map(item => item.id)]), more: cursor !== null, load: loadOlder } })
      return true
    } catch {
      olderAt = Date.now() + olderPauseMs
      return false
    } finally { readingOlder = false }
  }
  // A failure keeps the lines there are; without any there is nothing to show.
  const failed = () => { if (!news.items.length) close() }
  /** Every answer about the site brings the lines along, so both are read once a minute. */
  async function read(status: unknown) {
    if (!newsOpen(status)) { close(); return }
    if (reading || Date.now() - readAt < rejoinMs) return
    reading = true
    readAt = Date.now()
    try {
      renew(await readPage({ kind }))
    } catch (error) {
      // A refusal that says when to come back is a busy server, not a closed one.
      if (error instanceof Error && !(error instanceof MarketRateLimitError) && /^API_(403|404|410|503)$/.test(error.message)) close()
      else failed()
    } finally { reading = false }
  }
  /** A folded column only needs to know whether there is news; its lines are not asked for. */
  const readSwitch = (status: unknown) => { const open = newsOpen(status); if (!open && news.open) close(); else if (open && !news.open) publish({ ...news, open }) }
  let leave: (() => void) | undefined
  const follow = (watcher: Parameters<typeof watchSiteStatus>[0]) => (listener: () => void) => {
    listeners.add(listener)
    leave ??= watchSiteStatus(watcher)
    return () => {
      listeners.delete(listener)
      if (listeners.size) return
      leave?.()
      leave = undefined
    }
  }
  return { get: () => news, followLines: follow({ status: status => { void read(status) }, failed }), followSwitch: follow({ status: readSwitch }) }
}

const everything = newsFeed(), disclosures = newsFeed('disclosure')
const followNothing = () => () => {}
/** Newest first, read once a minute while a screen shows the lines. A page without a place for them asks for nothing. */
export function useNews(shown: boolean, enabled: boolean): News {
  return useSyncExternalStore(!enabled ? followNothing : shown ? everything.followLines : everything.followSwitch, everything.get)
}
/** Asked for by themselves: among the many articles of a day they would be pages apart. A server that does not know kinds sends the others too. */
export function useDisclosures(shown: boolean): News {
  return useSyncExternalStore(shown ? disclosures.followLines : followNothing, disclosures.get)
}

/** Whether the server sends summaries made by a model: seen in the latest filings, or in the lines a screen before this one read. */
export function useHasAiSummaries(asked: boolean) {
  const { items } = useNews(false, asked), filings = useDisclosures(asked).items
  return asked && [...items, ...filings].some(item => item.aiSummary)
}

const useNewsOpen = siteSwitch(newsOpen)
type AssetNews = { id: string; items: readonly NewsItem[]; next: string | null; failed?: boolean }
/**
 * The lines about one asset, read when it is chosen; an answer for the one chosen before is dropped.
 * While it is read the lines are still those of the asset before, only to keep their place. `closed`: there is no news to show at all.
 */
export function useAssetNews(id: string | undefined) {
  const open = useNewsOpen()
  const [read, setRead] = useState<AssetNews>()
  const more = useRef<AbortController>(null)
  useEffect(() => {
    if (!open || !id) return
    const leaving = new AbortController()
    const settle = (next: AssetNews) => { if (!leaving.signal.aborted) setRead(next) }
    readPage({ assetId: serverName(id) }, leaving.signal).then(({ items, next }) => settle({ id, items, next }), () => settle({ id, items: [], next: null, failed: true }))
    return () => { leaving.abort(); more.current?.abort(); more.current = null }
  }, [open, id])
  const next = read?.next
  const loadMore = useCallback(async () => {
    if (!id || !next || more.current) return
    const leaving = more.current = new AbortController()
    try {
      const page = await readPage({ before: next, assetId: serverName(id) }, leaving.signal)
      if (leaving.signal.aborted) return
      setRead(last => {
        if (last?.id !== id || last.next !== next) return last
        const have = new Set(last.items.map(item => item.id))
        return { id, items: [...last.items, ...page.items.filter(item => !have.has(item.id))], next: page.next === next ? null : page.next }
      })
    } catch { /* The button stays for another try. */ } finally { if (more.current === leaving) more.current = null }
  }, [id, next])
  const state = !open || !id ? 'closed' : read?.id !== id ? 'reading' : read.failed ? 'failed' : 'read'
  return { state, items: read?.items ?? [], more: Boolean(next), loadMore } as const
}
