/**
 * Regular trading hours, and the sessions before and after them. The days without trading are those of the server's own calendar (KRX and NYSE).
 * Past `covered` the days are not known yet, so nothing is said about the market: extend it with the server's calendar.
 */
type Span = readonly [from: string, to: string]
/** `overnight`: when the session that leads into the next trading day starts, the evening before; it lasts until `pre`. */
type Hours = { zone: string; opens: string; closes: string; pre: Span; after: Span; overnight?: string; covered: string; closed: readonly string[]; special: Readonly<Record<string, { opens?: string; closes?: string; pre?: null; after?: Span }>> }
export const marketHours = {
  korea: {
    zone: 'Asia/Seoul', opens: '09:00', closes: '15:30', pre: ['08:00', '08:50'], after: ['15:40', '20:00'], covered: '2027-01-31',
    closed: ['2026-12-25', '2026-12-31', '2027-01-01'],
    // The first day of a year starts an hour later, with nothing before it.
    special: { '2027-01-04': { opens: '10:00', pre: null } },
  },
  us: {
    zone: 'America/New_York', opens: '09:30', closes: '16:00', pre: ['04:00', '09:30'], after: ['16:00', '20:00'], overnight: '21:00', covered: '2027-12-31',
    closed: ['2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'],
    special: { '2026-12-24': { closes: '13:00', after: ['13:00', '17:00'] }, '2027-11-26': { closes: '13:00', after: ['13:00', '17:00'] } },
  },
} satisfies Record<string, Hours>

const dayMs = 86_400_000
const formats = new Map<string, Intl.DateTimeFormat>()
/** The wall clock of a zone, as if it were UTC. */
function wall(zone: string, at: number) {
  let format = formats.get(zone)
  if (!format) formats.set(zone, format = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }))
  return Date.parse(`${format.format(at).replace(' ', 'T')}Z`)
}
const dayOf = (wallMs: number) => new Date(wallMs).toISOString().slice(0, 10)
/** The instant a zone's clock shows this time. No session starts or ends near a change of summer time. */
function instant(zone: string, day: string, time: string) {
  const local = Date.parse(`${day}T${time}:00Z`)
  return local - (wall(zone, local) - local)
}
function session(hours: Hours, day: string) {
  if (day > hours.covered || [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()) || hours.closed.includes(day)) return null
  const special = hours.special[day], at = (time: string) => instant(hours.zone, day, time)
  const span = ([from, to]: Span) => ({ from: at(from), to: at(to) })
  return { regular: span([special?.opens ?? hours.opens, special?.closes ?? hours.closes]), pre: special?.pre === null ? null : span(hours.pre), after: span(special?.after ?? hours.after) }
}

type MarketState = { state: 'pre' | 'open' | 'after' | 'overnight' | 'closed' | 'holiday'; until?: number }
/** `holiday` is a day without trading. `until` is the end of the regular session or of the one after it, and otherwise the next regular opening. */
export function marketState(hours: Hours, now: number): MarketState | null {
  const local = wall(hours.zone, now), today = dayOf(local), tomorrow = dayOf(local + dayMs)
  if (today > hours.covered) return null
  const current = session(hours, today)
  const during = (span: { from: number; to: number } | null | undefined) => span ? now >= span.from && now < span.to : false
  if (current && during(current.regular)) return { state: 'open', until: current.regular.to }
  if (current && during(current.after)) return { state: 'after', until: current.after.to }
  const overnight = hours.overnight !== undefined && (now >= instant(hours.zone, today, hours.overnight) ? session(hours, tomorrow) !== null : current?.pre != null && now < current.pre.from)
  const state = overnight ? 'overnight' : during(current?.pre) ? 'pre' : current ? 'closed' : 'holiday'
  for (let ahead = 0; ahead < 14; ahead++) {
    const next = session(hours, dayOf(local + ahead * dayMs))
    if (next && next.regular.from > now) return { state, until: next.regular.from }
  }
  return { state }
}
