import { useSyncExternalStore } from 'react'
import { marketBinding } from '../../lib/market/api'
import { MarketRateLimitError, marketGet } from '../../lib/market/http'
import { boardAssetIds } from './board-groups'

/** `publishedOn` is the day it came out. `publishedAt` is its time when that is known; `seenAt` is when we first had the line. */
export type NewsItem = { id: string; kind: string; source?: string; title: string; publisher: string; url: string; publishedOn: string; seenAt: string; publishedAt?: string | null; assetId?: string | null }
type News = { open: boolean; items: readonly NewsItem[] }

const lifetimeMs = 60_000, checkMs = 15_000
// A server without news is asked again now and then, not every minute by every page.
const closedMs = 10 * 60_000
const openKey = 'orne:news-open'
const wasOpen = () => { try { return localStorage.getItem(openKey) === '1' } catch { return false } }
// The last visit's answer keeps the column's place until the first reply, so the page is laid out once.
let news: News = { open: wasOpen(), items: [] }
let nextAt = 0
let reading = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

// The server calls an asset by its symbol, except these.
const serverNames: Record<string, string> = { SAMSUNG: 'samsung-binance', ANT: 'anthropic' }
const serverName = (id: string) => {
  const symbol = marketBinding(id)?.symbol.split('/')[0] ?? ''
  return serverNames[symbol] ?? symbol.toLowerCase()
}
/** The page of the asset a line is about: one on the board, or a Korean stock the server serves now. */
export function newsAssetId(assetId: string | null | undefined, servedIds: readonly string[]) {
  return assetId ? [...boardAssetIds, ...servedIds].find(id => serverName(id) === assetId) : undefined
}

const seoulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })
/** The time of a line that came out today in Korea: the published one, or the one we saw it at. Any other line shows only its day. */
export function newsTime(item: NewsItem) {
  const time = new Date(item.publishedAt ?? item.seenAt)
  return item.publishedOn === seoulDate.format(new Date()) && seoulDate.format(time) === item.publishedOn ? time : null
}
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
    return [{ id: text(item.id) ? item.id : item.url, kind: item.kind, source: text(item.source?.id) ? item.source.id : undefined, title: item.title, publisher: item.publisher, url: item.url, publishedOn, seenAt: item.seenAt, publishedAt, assetId: item.assetId }]
  })
}
function publish(next: News) {
  news = next
  try { if (next.open) localStorage.setItem(openKey, '1'); else localStorage.removeItem(openKey) } catch { /* Only the first layout depends on it. */ }
  listeners.forEach(listener => listener())
}
async function check() {
  if (reading || document.hidden || Date.now() < nextAt) return
  reading = true
  try {
    const items = readNews(await marketGet<unknown>('/news?limit=30', new AbortController().signal))
    nextAt = Date.now() + lifetimeMs
    publish({ open: true, items })
  } catch (error) {
    // A refusal that says when to come back is a busy server, not a closed one.
    const closed = error instanceof Error && !(error instanceof MarketRateLimitError) && /^API_(403|404|410|503)$/.test(error.message)
    nextAt = Date.now() + (closed ? closedMs : lifetimeMs)
    // Another failure keeps the lines there are; without any there is nothing to show.
    if (closed || !news.items.length) publish({ open: false, items: [] })
  } finally { reading = false }
}
const onCheck = () => { void check() }
function subscribe(listener: () => void) {
  listeners.add(listener)
  onCheck()
  if (timer === undefined) {
    timer = setInterval(onCheck, checkMs)
    document.addEventListener('visibilitychange', onCheck)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    clearInterval(timer)
    timer = undefined
    document.removeEventListener('visibilitychange', onCheck)
  }
}

/** Newest first, read once a minute while a screen shows it. */
export function useNews(): News {
  return useSyncExternalStore(subscribe, () => news)
}
