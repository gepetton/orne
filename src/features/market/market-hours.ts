/**
 * Regular trading hours. The days without trading are those of the server's own calendar (KRX and NYSE).
 * Past `covered` the days are not known yet, so nothing is said about the market: extend it with the server's calendar.
 */
type Hours = { zone: string; opens: string; closes: string; covered: string; closed: readonly string[]; special: Readonly<Record<string, { opens?: string; closes?: string }>> }
export const marketHours = {
  korea: {
    zone: 'Asia/Seoul', opens: '09:00', closes: '15:30', covered: '2027-01-31',
    closed: ['2026-12-25', '2026-12-31', '2027-01-01'],
    // The first day of a year starts an hour later.
    special: { '2027-01-04': { opens: '10:00' } },
  },
  us: {
    zone: 'America/New_York', opens: '09:30', closes: '16:00', covered: '2027-12-31',
    closed: ['2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'],
    special: { '2026-12-24': { closes: '13:00' }, '2027-11-26': { closes: '13:00' } },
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
  if ([0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()) || hours.closed.includes(day)) return null
  const special = hours.special[day]
  return { opensAt: instant(hours.zone, day, special?.opens ?? hours.opens), closesAt: instant(hours.zone, day, special?.closes ?? hours.closes) }
}

export type MarketState = { state: 'open' | 'closed' | 'holiday'; until?: number; since?: number }
/** `holiday` is a whole day without trading. `until` is the next close or opening, `since` the close earlier today. */
export function marketState(hours: Hours, now: number): MarketState | null {
  const local = wall(hours.zone, now), today = dayOf(local)
  if (today > hours.covered) return null
  const current = session(hours, today)
  if (current && now >= current.closesAt) return { state: 'closed', since: current.closesAt }
  if (current && now >= current.opensAt) return { state: 'open', until: current.closesAt }
  const state = current ? 'closed' : 'holiday'
  for (let ahead = 0; ahead < 14; ahead++) {
    const day = dayOf(local + ahead * dayMs)
    if (day > hours.covered) break
    const next = session(hours, day)
    if (next) return { state, until: next.opensAt }
  }
  return { state }
}
