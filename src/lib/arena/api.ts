import type { OrderPriceFilters } from "../account/order-price-filters"
import { formatSignedTradeRate, formatTradeRate } from '../trading-format'
export { executionFeeLabel } from '../currency'
import { memberApi, MemberApiError, memberError } from '../account/api'
import { marketGet } from '../market/http'
import { arenaPath, arenaTradePath } from '../site/page-paths'
export type Page<T> = { items: T[]; nextCursor: string | null }
export type Competition = {
  id: string; name: string; status: string; timeZone: string; startsAt: string; endsAt: string
  registrationOpen: boolean; initialCurrency: string; initialCapital: string
  reportingCurrency: string; tradingEnabled: boolean; tradingTimePolicy: string
  /** Fixed per contest; absent on servers and contests without reserved orders. */
  reservedOrders?: boolean
}
export type Participation = Pick<Competition, 'id' | 'name' | 'status' | 'startsAt' | 'endsAt' | 'timeZone'> & { participantId: string; participantStatus: string }
type Balance = { currency: string; amountScale?: number; availableCash: string; reservedCash: string; totalCash: string }
export type Account = { currency: string | null; initialCapital: string | null; competitionId: string; participantId: string; participantStatus: string; tradingEnabled: boolean; publicNickname: string | null; balances: Balance[] }
export type Rank = { equityKrw?: string | null; participantId: string; kind: string; rank: number | null; returnPercent: string | null; valuationStatus: string; nickname: string | null }
type OwnRank = Rank & { equityKrw: string | null; totalPnl: string | null; reason: string | null }
export type Board = { items: Rank[]; mine?: OwnRank | null; eligibleCount: number; evaluatedCount: number; nextOffset: number | null; status: string; reason: string | null; provisional: boolean; evaluatedAt: string | null
  /** Someone's value used a pre-halt price (who is never sent); an ended contest waits on a halted price. */
  haltedQuoteAt?: string | null; pendingReason?: string | null }
export type Product = OrderPriceFilters & { id: string; code: string; marketId: string; assetId: string; assetCategory?: string | null; instrumentId: string; currency: string; unit: string; quantityStep: string; maxQuantity: string; executionFeeRate: string; tradingEnabled?: boolean }
export type Visibility = { holdingsPublic: boolean }
export const competitionPath = (id: string) => `/competitions/${encodeURIComponent(id)}`
export const accountPath = (id: string) => `/me${competitionPath(id)}/account`
export const tradeHref = (id: string) => `${arenaTradePath}?contest=${encodeURIComponent(id)}`
export const competitionHref = (id: string) => `${arenaPath}?contest=${encodeURIComponent(id)}`
export const readAccount = async (id: string, signal?: AbortSignal): Promise<Account | null> => {
  try { return await memberApi<Account>(accountPath(id), { signal }) }
  catch (e) { if (e instanceof MemberApiError && e.status === 404) return null; throw e }
}
export async function readArena<T>(path: string, privateRead: boolean, signal: AbortSignal): Promise<T> {
  const account = privateRead && /^\/me\/competitions\/([^/]+)\/account$/.exec(path)?.[1]
  if (account) return await readAccount(decodeURIComponent(account), signal) as T
  return privateRead ? memberApi<T>(path, { signal }) : marketGet<T>(path, signal)
}
export function arenaError(e: unknown) {
  if (e instanceof MemberApiError) {
    if (e.code === 'FINAL_RESULT_UNAVAILABLE') return '최종 정산 기록을 확인 중이에요. 잠시 후 다시 확인해 주세요.'
    if (e.code === 'PROFILE_NICKNAME_REQUIRED') return '계정의 닉네임을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'
    if (e.code === 'NICKNAME_PUBLIC_CONSENT_REQUIRED') return '닉네임 공개에 동의해 주세요.'
    if (e.code === 'COMPETITION_ALREADY_ENTERED_BEFORE_WITHDRAWAL') return '이전에 참가한 대회예요. 다음 대회부터 참가할 수 있어요.'
    if (e.code.includes('REGISTRATION') || e.code.includes('COMPETITION_CLOSED')) return '참가할 수 있는 시간이 지났어요. 대회를 새로고침해 주세요.'
  }
  return memberError(e)
}
export function arenaNumber(value: string | null | undefined, digits = 2) {
  return value == null ? '—' : formatTradeRate(value, digits)
}
export function arenaPercent(value: string | null, digits = 2) {
  return value == null ? '—' : formatSignedTradeRate(value, digits) + '%'
}
export function arenaDate(value: string | null, timeZone = 'Asia/Seoul') {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
}
export function competitionPeriod(startsAt: string | null, endsAt: string | null, timeZone: string) {
  if (!startsAt || !endsAt) return '—'
  const start = Date.parse(startsAt)
  const end = Date.parse(endsAt)
  if (!(start < end)) return '—'
  const date = new Intl.DateTimeFormat('ko-KR', { timeZone, dateStyle: 'long' })
  const startsOnDayBoundary = (time: number) => date.format(time) !== date.format(time - 1)
  if (startsOnDayBoundary(start) && startsOnDayBoundary(end)) {
    const lastDay = end - 1
    const year = new Intl.DateTimeFormat('ko-KR', { timeZone, year: 'numeric' })
    const monthDay = new Intl.DateTimeFormat('ko-KR', { timeZone, month: 'long', day: 'numeric' })
    const through = year.format(start) === year.format(lastDay) ? monthDay : date
    return date.format(start) === date.format(lastDay) ? date.format(start) : `${date.format(start)} ~ ${through.format(lastDay)}`
  }
  return `${arenaDate(startsAt, timeZone)} 시작, ${arenaDate(endsAt, timeZone)} 종료`
}
export const competitionStatus = (status: string) => ({ registration: '참가 접수', running: '진행 중', finished: '종료' }[status] || status)
