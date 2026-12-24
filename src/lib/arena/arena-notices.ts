import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { memberApi } from '../account/api'
import { socketOrderCommand, subscribePrivateNotices } from '../personal/private-socket'

/**
 * Lists that change only with the member's own orders, fills and conversions poll
 * every 15 s, or every 60 s while the member channel pushes those changes. Reads that follow prices
 * or FX (valuation, buying power, risk) keep their own 15 s polling.
 */
export const arenaListPollMs = (live: boolean) => live ? 60_000 : 15_000
export const ArenaListPollContext = createContext(arenaListPollMs(false))
export const useArenaListPoll = () => useContext(ArenaListPollContext)

/**
 * Member channel state for one competition's trading screen. Each pushed financial notice and every
 * (re)connection advances `setRevision`, so the screen rereads its REST snapshot. `live` is true
 * while notices arrive.
 */
export function useArenaNotices(competitionId: string | null, setRevision: Dispatch<SetStateAction<number>>) {
  const [live, setLive] = useState(false)
  useEffect(() => {
    if (!competitionId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // One fill can bring several events (fill, conversion); reread once.
    const reread = () => { clearTimeout(timer); timer = setTimeout(() => setRevision(v => v + 1), 250) }
    const stop = subscribePrivateNotices(`arena:${competitionId}`, notice => {
      if (notice === 'down') setLive(false)
      else {
        if (notice === 'live') setLive(true)
        reread()
      }
    })
    return () => { clearTimeout(timer); stop(); setLive(false) }
  }, [competitionId, setRevision])
  return { live: !!competitionId && live }
}

/**
 * Calls `confirmed` when the server reports the member's request with `clientKey` as committed (a
 * `command` notice on the competition topic, sent for new commits and same-key resends alike). A
 * missed notice changes nothing: the screen keeps its resend path. The returned check tells a send
 * still in flight that its request was committed, whatever happened to the reply.
 */
export function useArenaCommandConfirmed(competitionId: string, clientKey: string | undefined, confirmed: () => void) {
  const latest = useRef({ clientKey, confirmed })
  const committed = useRef<string>(undefined)
  useLayoutEffect(() => { latest.current = { clientKey, confirmed } })
  useEffect(() => subscribePrivateNotices(`arena:${competitionId}`, (notice, data) => {
    const key = notice === 'command' && data && typeof data === 'object' ? (data as { clientKey?: unknown }).clientKey : undefined
    if (typeof key !== 'string' || key !== latest.current.clientKey) return
    committed.current = key
    latest.current.confirmed()
  }), [competitionId])
  return useCallback((key: string) => committed.current === key, [])
}

/** REST order routes the server also takes on the socket (`order.place{scope:arena,kind}`). */
export type ArenaPlaceKind = 'spot' | 'spot-limit'
export type ArenaCancelKind = 'spot-limit'

/** Websocket when the member channel is signed in (same server path), REST otherwise. */
export async function placeArenaOrder<T>(competitionId: string, kind: ArenaPlaceKind, restPath: string, order: unknown): Promise<T> {
  const sent = await socketOrderCommand<T>('order.place', { kind, competitionId, order }, 'arena')
  return sent ? sent.data : memberApi<T>(restPath, { method: 'POST', body: order })
}

export async function cancelArenaOrder<T>(competitionId: string, kind: ArenaCancelKind, restPath: string, orderId: string): Promise<T> {
  const sent = await socketOrderCommand<T>('order.cancel', { kind, competitionId, orderId }, 'arena')
  return sent ? sent.data : memberApi<T>(restPath, { method: 'POST' })
}
