import { rowsOf } from './market-filing'
import type { NewsItem } from './market-news'

/*
 * DEVELOPMENT ONLY, until the server sends the text of a filing.
 * Real ones come from news-sample.local/filing-sample.json, which git ignores; without it, one made-up filing stands in.
 */
type Example = Record<string, unknown>
const samples = import.meta.glob<unknown>('./news-sample.local/filing-sample.json', { eager: true, import: 'default' })
const madeUp: Example = { title: '삼성전기, 주식 소각 결정', body: {
  highlights: [{ label: '소각예정금액(원)', value: '146,701,455,500' }, { label: '보통주식 (주)', value: '2,000,000' }],
  blocks: [
    { type: 'group', label: '1. 소각할 주식의 종류와 수', rows: [{ label: '보통주식 (주)', value: '2,000,000' }, { label: '종류주식 (주)', value: '53,430' }] },
    { type: 'row', label: '3. 소각예정금액(원)', value: '146,701,455,500' },
    { type: 'row', label: '6. 소각할 주식의 취득방법', value: '기취득 자기주식' },
    { type: 'table', head: ['구분(단위:대,%)', '당기실적 (2026년11월)', '전기실적 (2026년10월)', '전년동기실적 (2025년11월)'], rows: [['국내', '56,813', '53,822', '63,170']] },
    { type: 'text', text: '예시 문단입니다.' },
  ], truncated: false } }
const sample = Object.values(samples)[0] as { details?: Record<string, Example> } | undefined
const all = sample?.details ? Object.values(sample.details) : [madeUp]
const found = new Map<string, Example>()

/** Gives a line what the server does not send yet: that it has a text, and the values that matter most in it. */
export function markExamples(items: NewsItem[]): NewsItem[] {
  return items.map(item => {
    if (item.hasBody !== undefined && item.highlights) return item
    const example = all.find(entry => entry.body && (entry.id === item.id || entry.url === item.url || (!entry.url && entry.title === item.title)))
    if (!example) return item
    found.set(item.id, { ...item, source: { id: item.source }, body: example.body })
    return { ...item, hasBody: item.hasBody ?? true, highlights: item.highlights ?? rowsOf((example.body as Example).highlights) }
  })
}
export const exampleFiling = (id: string) => found.get(id) ?? all.find(entry => entry.id === id)
