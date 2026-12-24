const dayMs = 86_400_000
/** 15:30 and 20:00 KST, as UTC offsets of the day. */
const closeOffsets = [6.5 * 3_600_000, 11 * 3_600_000]

function closesAround(now: number) {
  const today = Math.floor(now / dayMs) * dayMs
  return Array.from({ length: 9 }, (_, index) => today + (index - 4) * dayMs)
    .filter(day => ![0, 6].includes(new Date(day).getUTCDay()))
    .flatMap(day => closeOffsets.map(offset => day + offset))
}

// The source trades around the clock, holidays included: a price this recent is only between quotes.
const briefMs = 5 * 60_000
/** When a remembered comparison has to be judged again. */
export function nextDomesticCloseCheck(asOf: string, now: number) {
  const brief = Date.parse(asOf) + briefMs
  return brief > now ? brief : closesAround(now).find(close => close > now) ?? now + dayMs
}

// On a holiday the weekday hours pass without a close. A price observed this long after them and
// still compared with the earlier close shows that. Sooner cannot tell: on a trading day the
// comparison waits up to an hour for the exchange rate published after the close.
const rolloverMs = 90 * 60_000
/** Whether a comparison this page remembered, not one the server sent, is with a close that a newer one has replaced. */
export function domesticCloseReplaced(closesAt: string, asOf: string, now: number) {
  if (now - Date.parse(asOf) < briefMs) return false
  const latest = closesAround(now).findLast(close => close <= now) ?? 0
  return Date.parse(closesAt) < latest && Date.parse(asOf) < latest + rolloverMs
}
