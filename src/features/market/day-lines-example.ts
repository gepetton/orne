import { marketBinding, marketGet } from '../../lib/market/api'
import { MarketRateLimitError } from '../../lib/market/http'
import { readCandleReply } from '../../lib/market/candle-reply'

/* DEVELOPMENT ONLY. For the assets the server's answer leaves out, the hourly closes of the last 24 hours, asset by asset, once per page view. */
const none: number[] = []
const hourMs = 3_600_000
const read = new Map<string, Promise<number[]>>()
const gapMs = 200, longestWaitMs = 20_000
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
// The server limits history reads, so one line is read after another, and a refused one once more when it says so.
let last: Promise<unknown> = Promise.resolve()
function inTurn(work: () => Promise<number[]>): Promise<number[]> {
  const turn = last.then(work).catch(async (error: unknown) => {
    if (!(error instanceof MarketRateLimitError)) return none
    await wait(Math.min(longestWaitMs, Math.max(0, error.retryAt - Date.now()) + gapMs))
    return work().catch(() => none)
  })
  last = turn.then(() => wait(gapMs))
  return turn
}
async function closes(id: string) {
  const binding = marketBinding(id)
  if (!binding) return none
  const to = Math.ceil(Date.now() / hourMs) * hourMs
  const query = new URLSearchParams({ interval: '1h', currency: binding.currency, limit: '30', from: new Date(to - 25 * hourMs).toISOString(), to: new Date(to).toISOString() })
  const reply = readCandleReply(await marketGet<unknown>(`/instruments/${encodeURIComponent(binding.instrumentId)}/reference-bars?${query}`, AbortSignal.timeout(10_000)))
  return reply.status === 'available' ? reply.items.toSorted((a, b) => a.time - b.time).map(bar => bar.close) : none
}

export default function readLine(id: string) {
  let reading = read.get(id)
  if (!reading) {
    reading = inTurn(() => closes(id))
    read.set(id, reading)
  }
  return reading
}
