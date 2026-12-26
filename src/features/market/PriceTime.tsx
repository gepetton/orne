import { useEffect, useState } from 'react'

const oldAfterMs = 300_000, dayMs = 86_400_000
/** A clock that reads as Korean time in UTC. Korea keeps one offset all year. */
const korea = (time: number) => new Date(time + 32_400_000).toISOString()

/** The time of a price once it is more than five minutes old, whatever its feed calls it. A quiet market is not marked before that. */
export function PriceTime({ asOf }: { asOf: string }) {
  const at = Date.parse(asOf)
  const [now, setNow] = useState(Date.now)
  const old = now - at > oldAfterMs, today = korea(now).slice(0, 10) === korea(at).slice(0, 10)
  // Looks again when the price turns old, and at midnight, when its time needs a date.
  const next = !old ? at + oldAfterMs + 1 : today ? Date.parse(`${korea(now).slice(0, 10)}T00:00:00+09:00`) + dayMs : null
  useEffect(() => {
    if (next === null) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()))
    return () => clearTimeout(timer)
  }, [next, now])
  return old && <time dateTime={asOf} className="numerals flex-none text-[11px] leading-4 whitespace-nowrap text-muted" data-price-time="">{today ? '' : `${korea(at).slice(5, 10).replace('-', '.')} `}{korea(at).slice(11, 16)} 기준</time>
}
