import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { marketBinding } from '../../lib/market/api'
import { MarketRateLimitError, marketGet } from '../../lib/market/http'
import { siteSwitch, watchSiteStatus } from '../../lib/site/shared-status'
import { boardAssetIds } from './board-groups'
import { rowsOf, withFilingExamples, type FilingRow } from './market-filing'

/** `hasBody`: the server also has what it says, at `/news/<id>`, and `highlights` are the values that matter most in it. `publishedOn` is the day it came out. `publishedAt` is its time when that is known; `seenAt` is when we first had the line. */
export type NewsItem = { id: string; kind: string; source?: string; title: string; publisher: string; url: string; publishedOn: string; seenAt: string; publishedAt?: string | null; assetId?: string | null; assetIds?: readonly string[]; hasBody?: boolean; highlights?: readonly FilingRow[] }
/** The lines read past the first page. `load` answers whether it brought another page. */
export type OlderNews = { ids: ReadonlySet<string>; more: boolean; load: () => Promise<boolean> }
type News = { open: boolean; items: readonly NewsItem[]; older: OlderNews }

// Coming back to the market soon does not read the lines again.
const rejoinMs = 50_000
const openKey = 'orne:news-open'
const wasOpen = () => { try { return localStorage.getItem(openKey) === '1' } catch { return false } }
// The last visit's answer keeps the column's place until the first reply, so the page is laid out once.
const noOlder: OlderNews = { ids: new Set(), more: false, load: loadOlder }
let news: News = { open: wasOpen(), items: [], older: noOlder }
// Where the page after the last line starts, as the server wrote it.
let cursor: string | null = null
let readingOlder = false
let olderAt = -Infinity
const olderPauseMs = 15_000
let readAt = -Infinity
let reading = false
const listeners = new Set<() => void>()

// The server calls an asset by its symbol, except these.
const serverNames: Record<string, string> = { SAMSUNG: 'samsung-binance', ANT: 'anthropic' }
const serverName = (id: string) => {
  const symbol = marketBinding(id)?.symbol.split('/')[0] ?? ''
  return serverNames[symbol] ?? symbol.toLowerCase()
}
/** Whether a line is first of all about this asset. */
export const isNewsOf = (item: NewsItem, id: string) => item.assetId === serverName(id)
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
/** What a line is: a statement of the central bank, an article of the press, or what a company filed. */
export const newsKind = (item: NewsItem) => item.source === 'fed-press' ? '속보' : item.kind === 'news' ? '뉴스' : '공시'
/** What the central bank announces and the press writes, apart from what companies file. */
export const isNewsFlash = (item: NewsItem) => item.kind === 'news' || item.source === 'fed-press'

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
function webAddress(value: unknown) {
  if (!text(value)) return false
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}
/** Only complete lines that lead to a web page; anything else is left out. */
export function readNews(reply: unknown): NewsItem[] {
  const items = (reply as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) throw new Error('NEWS_REPLY_INVALID')
  return items.flatMap((item: Partial<Omit<NewsItem, 'source'>> & { source?: { id?: unknown } | null } | null) => {
    if (!item || !text(item.title) || !text(item.publisher) || !text(item.kind) || !text(item.url) || !webAddress(item.url) || !text(item.seenAt) || !Number.isFinite(Date.parse(item.seenAt))) return []
    const publishedAt = text(item.publishedAt) && Number.isFinite(Date.parse(item.publishedAt)) ? item.publishedAt : null
    const publishedOn = text(item.publishedOn) && /^\d{4}-\d{2}-\d{2}$/.test(item.publishedOn) && Number.isFinite(Date.parse(item.publishedOn)) ? item.publishedOn : seoulDate.format(new Date(publishedAt ?? item.seenAt))
    return [{ id: text(item.id) ? item.id : item.url, kind: item.kind, source: text(item.source?.id) ? item.source.id : undefined, title: item.title, publisher: item.publisher, url: item.url, publishedOn, seenAt: item.seenAt, publishedAt, assetId: item.assetId, assetIds: Array.isArray(item.assetIds) ? item.assetIds.filter(text) : [], hasBody: typeof item.hasBody === 'boolean' ? item.hasBody && text(item.id) : undefined, highlights: Array.isArray(item.highlights) ? rowsOf(item.highlights) : undefined }]
  })
}
function publish(next: News) {
  news = next
  try { if (next.open) localStorage.setItem(openKey, '1'); else localStorage.removeItem(openKey) } catch { /* Only the first layout depends on it. */ }
  listeners.forEach(listener => listener())
}
function close() {
  cursor = null
  publish({ open: false, items: [], older: noOlder })
}
async function readPage(before?: string, signal = new AbortController().signal, assetId?: string) {
  const reply = await marketGet<unknown>(`/news?limit=30${before === undefined ? '' : `&before=${encodeURIComponent(before)}`}${assetId === undefined ? '' : `&assetId=${encodeURIComponent(assetId)}`}`, signal)
  const next = (reply as { nextBefore?: unknown } | null)?.nextBefore
  return { items: await withFilingExamples(readNews(reply)), next: text(next) ? next : null }
}
/** The server's order: the day it came out, then when it was first seen. */
const isAfter = (item: NewsItem, last: NewsItem) => item.publishedOn < last.publishedOn || (item.publishedOn === last.publishedOn && Date.parse(item.seenAt) <= Date.parse(last.seenAt))
/** The first page as it is now, then the lines already read that come after it. */
function renew({ items, next }: Awaited<ReturnType<typeof readPage>>) {
  const fresh = new Set(items.map(item => item.id)), last = items.at(-1)
  // Without a line in common the pages no longer meet, so the reading starts over.
  const rest = last && next !== null && news.items.some(item => fresh.has(item.id)) ? news.items.filter(item => !fresh.has(item.id) && isAfter(item, last)) : []
  if (!rest.length) cursor = next
  const ids = rest.length ? news.older.ids : noOlder.ids
  publish({ open: true, items: [...items, ...rest], older: { ids, more: cursor !== null, load: loadOlder } })
}
async function loadOlder() {
  const before = cursor
  if (before === null || readingOlder || Date.now() < olderAt) return false
  readingOlder = true
  try {
    const { items, next } = await readPage(before)
    // The first page started the reading over meanwhile.
    if (cursor !== before) return false
    cursor = next === before ? null : next
    const have = new Set(news.items.map(item => item.id)), added = items.filter(item => !have.has(item.id))
    publish({ open: true, items: [...news.items, ...added], older: { ids: new Set([...news.older.ids, ...added.map(item => item.id)]), more: cursor !== null, load: loadOlder } })
    return true
  } catch {
    olderAt = Date.now() + olderPauseMs
    return false
  } finally { readingOlder = false }
}
/** The operator's switch, on a server that has news at all. */
function newsOpen(status: unknown) {
  const { features, capabilities } = (status ?? {}) as { features?: Record<string, unknown> | null; capabilities?: Record<string, unknown> | null }
  return features?.news === true && capabilities?.news === 1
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
    renew(await readPage())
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

const followLines = follow({ status: status => { void read(status) }, failed })
const followSwitch = follow({ status: readSwitch })

/** Newest first, read once a minute while a screen shows the lines. */
export function useNews(shown = true): News {
  return useSyncExternalStore(shown ? followLines : followSwitch, () => news)
}

const useNewsOpen = siteSwitch(newsOpen)
type AssetNews = { id: string; items: readonly NewsItem[]; next: string | null }
/**
 * The lines about one asset, read when it is chosen; an answer for the one chosen before is dropped.
 * Until the first answer `current` is false and the lines are still those of the asset before, only to keep their place.
 */
export function useAssetNews(id: string | undefined) {
  const open = useNewsOpen()
  const [read, setRead] = useState<AssetNews>()
  const more = useRef<AbortController>(null)
  useEffect(() => {
    if (!open || !id) return
    const leaving = new AbortController()
    const settle = (next: AssetNews) => { if (!leaving.signal.aborted) setRead(next) }
    readPage(undefined, leaving.signal, serverName(id)).then(({ items, next }) => settle({ id, items, next }), () => settle({ id, items: [], next: null }))
    return () => { leaving.abort(); more.current?.abort(); more.current = null }
  }, [open, id])
  const next = read?.next
  const loadMore = useCallback(async () => {
    if (!id || !next || more.current) return
    const leaving = more.current = new AbortController()
    try {
      const page = await readPage(next, leaving.signal, serverName(id))
      if (leaving.signal.aborted) return
      setRead(last => {
        if (last?.id !== id || last.next !== next) return last
        const have = new Set(last.items.map(item => item.id))
        return { id, items: [...last.items, ...page.items.filter(item => !have.has(item.id))], next: page.next === next ? null : page.next }
      })
    } catch { /* The button stays for another try. */ } finally { if (more.current === leaving) more.current = null }
  }, [id, next])
  return { items: open && id && read ? read.items : [], current: read?.id === id, more: Boolean(next), loadMore }
}
