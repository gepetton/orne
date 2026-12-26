import { useEffect, useState } from 'react'
import { marketGet } from '../../lib/market/http'
import { readNews, type NewsItem } from './market-news'

export type FilingRow = { label: string; value: string }
type Row = FilingRow
type Block = { type: 'row' } & Row | { type: 'group'; label: string; rows: Row[] } | { type: 'table'; head: string[]; rows: string[][] } | { type: 'text'; text: string }
/** What a company filed, in its own words. Every value stays the text the server sent. `bare`: the server has the line and no text of it. */
export type Filing = { item: NewsItem; bare?: boolean; highlights: Row[]; blocks: Block[]; truncated: boolean }

type Entry = Record<string, unknown>
const entries = (value: unknown): Entry[] => Array.isArray(value) ? value.filter(entry => typeof entry === 'object' && entry !== null) : []
const word = (value: unknown) => typeof value === 'string' ? value : ''
const words = (value: unknown) => Array.isArray(value) ? value.map(word) : []
export const rowsOf = (value: unknown): Row[] => entries(value).flatMap(({ label, value: text }) => word(label) || word(text) ? [{ label: word(label), value: word(text) }] : [])
/** A block of a kind this page does not know is left out. */
function blockOf(entry: Entry): Block[] {
  if (entry.type === 'row') return rowsOf([entry]).map(row => ({ type: 'row', ...row }))
  if (entry.type === 'group') return [{ type: 'group', label: word(entry.label), rows: rowsOf(entry.rows) }]
  if (entry.type === 'table') return [{ type: 'table', head: words(entry.head), rows: Array.isArray(entry.rows) ? entry.rows.map(words) : [] }]
  return entry.type === 'text' && word(entry.text) ? [{ type: 'text', text: word(entry.text) }] : []
}
function readFiling(reply: unknown): Filing {
  const [item] = readNews({ items: [reply] })
  const body = (reply as { body?: Entry | null } | null)?.body
  if (item && !item.hasBody && !body) return { item, bare: true, highlights: [], blocks: [], truncated: false }
  if (!item || !body) throw new Error('FILING_REPLY_INVALID')
  const filing = { item, highlights: rowsOf(body.highlights), blocks: entries(body.blocks).flatMap(blockOf), truncated: body.truncated === true }
  if (!filing.highlights.length && !filing.blocks.length) throw new Error('FILING_EMPTY')
  return filing
}

const grouped = (value: bigint) => value.toString().replace(/\B(?=(\d{3})+$)/g, ',')
/** A large whole amount of won in 조 and 억, or null when the text is a smaller one or anything else. */
export function readableWon(value: string): string | null {
  const [, sign = '', digits = ''] = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)$/.exec(value.trim()) ?? []
  const amount = digits ? BigInt(digits.replaceAll(',', '')) : 0n
  const unit = 100_000_000n
  if (amount < unit) return null
  const count = (amount + unit / 2n) / unit
  const trillions = count / 10_000n, rest = count % 10_000n
  const text = [trillions && `${grouped(trillions)}조`, rest && `${grouped(rest)}억`].filter(Boolean).join(' ')
  return `${count * unit === amount ? '' : '약 '}${sign}${text}원`
}

// The development server shows examples until the real one sends bodies. A production build has none.
const examples = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test' ? () => import('./filing-example') : null
export const withFilingExamples = async (items: NewsItem[]) => examples ? (await examples()).markExamples(items) : items

const kept = new Map<string, Filing>()
async function load(id: string, signal: AbortSignal) {
  try { return readFiling(await marketGet<unknown>(`/news/${encodeURIComponent(id)}`, signal)) }
  catch (error) {
    const example = examples && !signal.aborted ? (await examples()).exampleFiling(id) : undefined
    if (example) return readFiling(example)
    throw error
  }
}
/** Undefined while it is read, null when it could not be. Without an id nothing is asked for. */
export function useFiling(id: string | undefined): Filing | null | undefined {
  const [filing, setFiling] = useState<Filing | null | undefined>(() => id === undefined ? undefined : kept.get(id))
  useEffect(() => {
    if (id === undefined || kept.has(id)) return
    const leaving = new AbortController()
    load(id, leaving.signal).then(read => { kept.set(id, read); if (!leaving.signal.aborted) setFiling(read) }, () => { if (!leaving.signal.aborted) setFiling(null) })
    return () => leaving.abort()
  }, [id])
  return filing
}
