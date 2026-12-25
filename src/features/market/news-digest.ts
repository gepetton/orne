import { readableWon, type FilingRow } from './market-filing'
import type { NewsItem } from './market-news'

/** What a line says at a glance. Every part is a value the filing gives under exactly the name asked for; without it the server's title stands. */
export type Digest = { title: string; detail?: string }
type Facts = {
  /** The value under this name. */
  of: (label: string) => string | undefined
  /** The same after a word that says what it is, and with its unit. */
  with: (before: string, label: string, unit?: string) => string | undefined
  /** An amount of won, shortened from 억 on. None for a zero or a dash. */
  won: (label: string) => string | undefined
  rows: readonly FilingRow[]
}
type Rule = (facts: Facts, title: string) => { title?: string; detail?: (string | undefined)[] }

const factsOf = (rows: readonly FilingRow[]): Facts => {
  const of = (label: string) => {
    const value = rows.find(row => row.label === label)?.value.replace(/\s+/g, ' ').trim()
    return value && value !== '-' ? value : undefined
  }
  return {
    of, rows,
    with: (before, label, unit = '') => { const value = of(label); return value && `${before} ${value}${unit}` },
    won: label => { const value = of(label); return value && /^[\d,]*[1-9][\d,]*$/.test(value) ? readableWon(value)?.replace('약 ', '') ?? `${value}원` : undefined },
  }
}
/** `주식 소각 결정` and 1,467억원 make `주식 소각 1,467억원`. */
const priced = (title: string, amount: string | undefined) => amount && `${title.replace(/ 결정$/, '')} ${amount}`
const statement: Rule = ({ of }) => ({ title: of('제목'), detail: [of('내용') ?? of('조회공시요구내용')] })
const ownShares = (verb: '처분' | '취득'): Rule => (facts, title) => ({
  title: priced(title, facts.won(`${verb}예정금액(원) · 보통주식`)), detail: [facts.with('보통주식', `${verb}예정주식(주) · 보통주식`, '주'), facts.of(`${verb}목적`)] })

/** Sales and profit, or the number sold, each with its change from a year before. Companies space these names and write their brackets differently; a figure without its unit is left out. */
function results(rows: readonly FilingRow[]) {
  const named = rows.map(({ label, value }) => ({ name: label.replace(/\s+/g, ''), value: value.trim() }))
  const find = (start: string) => named.find(({ name, value }) => name.startsWith(start) && /^[+-]?\d[\d,.]*$/.test(value))
  return [['매출액', '매출'], ['영업이익', '영업이익'], ['계', '합계']].map(([row, word]) => {
    const now = find(`${row}·당기실적`), unit = now && /\(단위:([^,()%]+)/.exec(now.name)?.[1]
    if (!now || !unit) return undefined
    const change = find(`${row}·전년동기대비증감율(%)`)
    // A total counted in 대 is of cars sold; what any other total counts is not said.
    return `${unit === '대' ? '판매' : word} ${now.value}${unit}${change ? ` 전년 동기 대비 ${change.value}%` : ''}`
  })
}

const rules: Record<string, Rule> = {
  '공급계약 체결': (facts, title) => ({ title: priced(title, facts.won('계약금액(원)')), detail: [facts.of('계약상대'), facts.with('매출액 대비', '매출액대비(%)', '%')] }),
  '주식 소각 결정': (facts, title) => ({ title: priced(title, facts.won('소각예정금액(원)')), detail: [facts.with('보통주식', '소각할 주식의 종류와 수 · 보통주식 (주)', '주'), facts.with('소각 예정일', '소각 예정일')] }),
  '자기주식 처분 결정': ownShares('처분'),
  '자기주식 취득 결정': ownShares('취득'),
  '자기주식 취득 신탁계약 체결 결정': (facts, title) => ({ title: priced(title, facts.won('계약금액(원)')), detail: [facts.of('계약목적'), facts.with('보통주식', '취득예정주식(주) · 보통주식', '주')] }),
  '자기주식 취득 신탁계약 해지 결정': facts => { const before = facts.won('계약금액(원) · 해지 전'); return { detail: [facts.of('해지목적'), before && `해지 전 계약금액 ${before}`] } },
  '다른 회사 지분 취득 결정': (facts, title) => ({ title: priced(title, facts.won('취득금액(원)')), detail: [facts.of('발행회사 · 회사명'), facts.of('취득목적')] }),
  '유상증자 결정': facts => { const buying = facts.won('자금조달의 목적 · 타법인 증권 취득자금(원)'); return { detail: [facts.of('증자방식'), buying && `타법인 증권 취득자금 ${buying}`] } },
  '회사 분할 결정': facts => ({ detail: [facts.of('분할설립회사 · 회사명'), facts.with('분할기일', '분할기일')] }),
  '생산 중단 공시': facts => ({ detail: [facts.of('생산중단분야'), facts.with('중단', '생산중단일자'), facts.with('재개 예정', '생산재개예정일자')] }),
  '대표이사 변경': facts => ({ detail: [facts.of('변경사유')] }),
  '주요 경영사항 공시': facts => ({ title: facts.of('제목'), detail: [facts.of('주요내용')] }),
  '기업가치 제고 계획 공시': facts => ({ detail: [facts.of('계획서 명칭')] }),
  '조회공시 답변': statement,
  '조회공시 요구': statement,
  // What was reported is not a fact, so the title never gives it alone.
  '보도에 대한 해명': (facts, title) => { const report = facts.of('풍문 또는 보도의 내용'); return { title: report && `${report} ${title}`, detail: [facts.of('풍문 또는 보도의 내용에 대한 해명내용')] } },
  '잠정 실적 발표': ({ rows }) => ({ detail: results(rows) }),
}

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthName = months.join('|')
const monthOf = (name = '') => `${months.indexOf(name) + 1}월`
/** The titles the central bank repeats, word for word but for their dates. Any other stays as it is. */
const fedTitles: [RegExp, (...parts: string[]) => string][] = [
  [/^Federal Reserve issues FOMC statement$/, () => '연준, FOMC 성명 발표'],
  [new RegExp(`^Federal Reserve Board and Federal Open Market Committee release economic projections from the (${monthName}) (\\d+)-(\\d+) FOMC meeting$`), (month, from, to) => `연준, ${monthOf(month)} ${from}~${to}일 FOMC 경제 전망 공개`],
  [new RegExp(`^Minutes of the Federal Open Market Committee, (${monthName}) (\\d+)-(\\d+), \\d{4}$`), (month, from, to) => `연준, ${monthOf(month)} ${from}~${to}일 FOMC 의사록 공개`],
  [new RegExp(`^Minutes of the Board's discount rate meetings on (${monthName}) (\\d+) and (${monthName}) (\\d+), \\d{4}$`), (month, day, later, last) => `연준, ${monthOf(month)} ${day}일과 ${monthOf(later)} ${last}일 할인율 회의 의사록 공개`],
]

/** `named`: the badge below names the company, so the title need not. */
export function newsDigest(item: NewsItem, named: boolean): Digest {
  if (item.source === 'fed-press') {
    for (const [pattern, korean] of fedTitles) {
      const found = pattern.exec(item.title)
      if (found) return { title: korean(...found.slice(1)), detail: item.title }
    }
    return { title: item.title }
  }
  if (item.kind !== 'disclosure') return { title: item.title }
  // The server writes `company, what it is (정정)`.
  const [, company = '', kind = item.title, note = ''] = /^([^,]+), (.+?)((?: \((?:정정|종속회사)\))*)$/.exec(item.title) ?? []
  const rule = Object.hasOwn(rules, kind) ? rules[kind] : undefined
  const said = item.highlights?.length ? rule?.(factsOf(item.highlights), kind) : undefined
  const own = [`${company}(주), `, `${company}, `].find(start => said?.title?.startsWith(start))
  const title = `${said?.title?.slice(own?.length ?? 0) ?? kind}${note}`
  return { title: named || !company ? title : `${company}, ${title}`, detail: said?.detail?.filter(Boolean).join(', ') || undefined }
}
