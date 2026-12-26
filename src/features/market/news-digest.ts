import { readableWon, type FilingRow } from './market-filing'
import type { NewsItem } from './market-news'

type Facts = {
  /** The value under this name. */
  of: (label: string) => string | undefined
  /** An amount of won, shortened from 억 on. None for a zero or a dash. */
  won: (label: string) => string | undefined
}
/** Every part is a value the filing gives under exactly the name asked for; without it the server's title stands. */
type Rule = (facts: Facts, title: string) => string | undefined

const factsOf = (rows: readonly FilingRow[]): Facts => {
  const of = (label: string) => {
    const value = rows.find(row => row.label === label)?.value.replace(/\s+/g, ' ').trim()
    return value && value !== '-' ? value : undefined
  }
  return { of, won: label => { const value = of(label); return value && /^[\d,]*[1-9][\d,]*$/.test(value) ? readableWon(value)?.replace('약 ', '') ?? `${value}원` : undefined } }
}
/** `주식 소각 결정` and 1,467억원 make `주식 소각 1,467억원`. */
const priced = (label: string): Rule => ({ won }, title) => { const amount = won(label); return amount && `${title.replace(/ 결정$/, '')} ${amount}` }
const named: Rule = ({ of }) => of('제목')

const rules: Record<string, Rule> = {
  '공급계약 체결': priced('계약금액(원)'),
  '주식 소각 결정': priced('소각예정금액(원)'),
  '자기주식 처분 결정': priced('처분예정금액(원) · 보통주식'),
  '자기주식 취득 결정': priced('취득예정금액(원) · 보통주식'),
  '자기주식 취득 신탁계약 체결 결정': priced('계약금액(원)'),
  '다른 회사 지분 취득 결정': priced('취득금액(원)'),
  '주요 경영사항 공시': named,
  '조회공시 답변': named,
  '조회공시 요구': named,
  // What was reported is not a fact, so the title never gives it alone.
  '보도에 대한 해명': ({ of }, title) => { const report = of('풍문 또는 보도의 내용'); return report && `${report} ${title}` },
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

/** The title of a line at a glance, with the `original` where it is translated. `named`: the badge below names the company, so the title need not. */
export function newsDigest(item: NewsItem, named: boolean): { title: string; original?: string } {
  if (item.source === 'fed-press') {
    for (const [pattern, korean] of fedTitles) {
      const found = pattern.exec(item.title)
      if (found) return { title: korean(...found.slice(1)), original: item.title }
    }
    return { title: item.title }
  }
  if (item.kind !== 'disclosure') return { title: item.title }
  // The server writes `company, what it is (정정)`.
  const [, company = '', kind = item.title, note = ''] = /^([^,]+), (.+?)((?: \((?:정정|종속회사)\))*)$/.exec(item.title) ?? []
  const rule = Object.hasOwn(rules, kind) ? rules[kind] : undefined
  const said = item.highlights?.length ? rule?.(factsOf(item.highlights), kind) : undefined
  const own = [`${company}(주), `, `${company}, `].find(start => said?.startsWith(start))
  const title = `${said?.slice(own?.length ?? 0) ?? kind}${note}`
  return { title: named || !company ? title : `${company}, ${title}` }
}
