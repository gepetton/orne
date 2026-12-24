import { memberApi } from '../account/api'
import type { Competition } from './products'

export const monthlyProductCount = 24
const finalValuation = { method: 'best_bid_v1', maxQuoteAgeSeconds: 300 }
export type MonthlyLineupItem = { code: string; assetId: string; name: string | null; marketId: string; currency: string; quantityStep: string; registered: boolean; blockedBy: string | null }
export type MonthlyPlan = { publishAt: string; approvalCommand: string }
// `plan` is null until approve-monthly succeeds. A server that does not report it leaves it undefined.
// `exitRule` is null through January and before registration; February contests keep selling an exit's remainder.
export type MonthlyLineup = { fingerprint: string; registered: boolean; finalValuation: string | null; exitRule?: string | null; items: MonthlyLineupItem[]; plan?: MonthlyPlan | null }
type SpotTerm = { code: string; asset_id: string; market_id: string; currency: string; quantity_step: number }
export type MonthlyPreview = {
  fingerprint: string; version: number; action: string; data: { publishAt?: string }
  terms: {
    id?: string; name?: string; start?: string; end?: string; spots?: SpotTerm[] | null
    capital?: { currency?: string; initial_capital?: number } | null
    finalValuation?: { method?: string; max_quote_age_seconds?: number } | null
    leverage?: unknown; futures?: unknown; observation?: unknown; review?: unknown; roster?: unknown
  }
}
export const monthlyLineupPath = (id: string) => `/competitions/${encodeURIComponent(id)}/monthly-lineup`

const kstOffsetMs = 9 * 60 * 60 * 1000
function kstMonthStart(value: string) {
  const date = new Date(Date.parse(value) + kstOffsetMs)
  return date.getUTCDate() === 1 && date.getTime() % (24 * 60 * 60 * 1000) === 0 ? date.getUTCFullYear() * 12 + date.getUTCMonth() : null
}
// The admin list has no calendar code, so this follows the server's own month check: whole KST calendar month.
export function isMonthlyDraft(contest: Competition) {
  if (contest.status !== 'draft' || contest.timeZone !== 'Asia/Seoul') return false
  const start = kstMonthStart(contest.startsAt), end = kstMonthStart(contest.endsAt)
  return start !== null && end === start + 1
}
// Reads a datetime-local value as KST whatever the device time zone is.
export function kstInstant(value: string) {
  const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? Date.parse(`${value}:00+09:00`) : NaN
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}
export function lineupProblems(lineup: MonthlyLineup) {
  const problems: string[] = []
  if (lineup.items.length !== monthlyProductCount) problems.push(`종목이 ${monthlyProductCount}개여야 하는데 ${lineup.items.length}개입니다.`)
  if (new Set(lineup.items.map(item => item.code)).size !== lineup.items.length) problems.push('같은 상품 코드가 두 번 들어 있습니다.')
  return problems
}
const sameTime = (a: string | undefined, b: string) => !!a && Date.parse(a) === Date.parse(b)
export function previewProblems(contest: Competition, lineup: MonthlyLineup, preview: MonthlyPreview, publishAt: string) {
  const problems = lineupProblems(lineup)
  const { terms } = preview
  const check = (ok: boolean, message: string) => { if (!ok) problems.push(message) }
  check(/^[0-9a-f]{64}$/.test(preview.fingerprint), '승인에 필요한 확인 지문이 없습니다.')
  check(preview.action === 'approve-monthly' && preview.version === contest.version, '미리보기가 지금 보고 있는 대회 버전과 다릅니다.')
  check(terms.id === contest.id && terms.name === contest.name, '미리보기의 대회가 선택한 대회와 다릅니다.')
  check(sameTime(terms.start, contest.startsAt) && sameTime(terms.end, contest.endsAt), '대회 기간이 다르거나 없습니다.')
  check(sameTime(preview.data.publishAt, publishAt), '공개 시각이 입력한 시각과 다르거나 없습니다.')
  check(terms.capital?.currency === 'KRW' && contest.initialCapital !== null && Number(terms.capital.initial_capital) === Number(contest.initialCapital), '시작금이 다르거나 없습니다.')
  const spots = new Map((terms.spots ?? []).map(spot => [spot.code, spot]))
  check((terms.spots ?? []).length === lineup.items.length, `승인할 종목이 ${lineup.items.length}개여야 하는데 ${(terms.spots ?? []).length}개입니다.`)
  const different = lineup.items.filter(item => {
    const spot = spots.get(item.code)
    return !spot || spot.asset_id !== item.assetId || spot.market_id !== item.marketId || spot.currency !== item.currency || Number(spot.quantity_step) !== Number(item.quantityStep)
  })
  check(!different.length, `고정 목록과 다른 종목이 있습니다: ${different.map(item => item.name ?? item.code).join(', ')}`)
  check(terms.finalValuation?.method === finalValuation.method && terms.finalValuation.max_quote_age_seconds === finalValuation.maxQuoteAgeSeconds, `종료 평가가 ${finalValuation.method}·${finalValuation.maxQuoteAgeSeconds}초가 아닙니다.`)
  check([terms.leverage, terms.futures, terms.observation, terms.review].every(value => value == null), '선물 설정이 들어 있습니다.')
  check(terms.roster == null, '초대 명단이 걸린 대회입니다.')
  return problems
}
/** After a lost response: did this exact command reach the server? null means this command has no such check. */
export async function monthlyCommandApplied(body: Record<string, unknown>): Promise<boolean | null> {
  if ((body.action !== 'configure-monthly-lineup' && body.action !== 'approve-monthly') || typeof body.competitionId !== 'string') return null
  const lineup = await memberApi<MonthlyLineup>(`/admin${monthlyLineupPath(body.competitionId)}`)
  if (body.action === 'configure-monthly-lineup') return lineup.registered
  return lineup.plan === undefined ? null : lineup.plan?.approvalCommand === body.commandId
}
