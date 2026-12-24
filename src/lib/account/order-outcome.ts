import { MemberApiError } from './api'

/**
 * What a failed order request (order, condition, conversion, position exit) means for the request
 * the screen keeps for retry. Every request carries a client key: the server answers a repeat of the
 * same key and body with the first result, so resending an unknown outcome never doubles it.
 *
 * - `rejected`: the server refused it before taking it. Nothing to confirm.
 * - `accepted`: the server already holds a request under this key (`*_KEY_CONFLICT`). Reread.
 * - `unknown`: a lost connection or a server failure. Resend the same request.
 */
export type OrderOutcome = 'rejected' | 'accepted' | 'unknown'

// Answered by the site feature gate before the controller runs, so nothing was taken.
const refusedBeforeHandling = new Set(['ORDERS_PAUSED', 'FEATURE_CLOSED'])
// Checked only after the server has looked for an earlier request under the same key, so even a
// resend that gets one of these was never taken.
const refusedAfterReplay = new Set(['RESERVED_PRICE_ALREADY_REACHED', 'RESERVED_PRICE_UNAVAILABLE', 'RESERVED_ORDERS_NOT_IN_COMPETITION', 'RESERVED_ORDERS_CLOSED'])

/** `resend` is true when the request is a retry of an earlier unknown outcome. */
export function orderOutcome(error: unknown, resend: boolean): OrderOutcome {
  if (!(error instanceof MemberApiError)) return 'unknown'
  if (error.code.endsWith('_KEY_CONFLICT')) return 'accepted'
  if (refusedAfterReplay.has(error.code)) return 'rejected'
  // The first try may still have gone through before the switch closed: keep it for later.
  if (refusedBeforeHandling.has(error.code)) return resend ? 'unknown' : 'rejected'
  return error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status) ? 'rejected' : 'unknown'
}

const resendWaitsMs = [1000, 3000]

// A paused switch, a signed-out member or a rate limit do not clear within seconds.
function worthResending(error: unknown) {
  if (!(error instanceof MemberApiError)) return true
  if (refusedBeforeHandling.has(error.code)) return false
  return error.status === 0 || error.status === 408 || error.status >= 500
}

/** A failed send with what it means; `error` is the server or network error for the message. */
export class OrderFailure extends Error {
  readonly error: unknown
  readonly outcome: OrderOutcome
  constructor(cause: unknown, outcome: OrderOutcome) { super('ORDER_FAILURE'); this.error = cause; this.outcome = outcome }
}

/**
 * Sends, and quietly resends the same request a couple of times while the outcome stays unknown, so
 * a brief disconnection or a busy server resolves without the member pressing anything. A failure
 * is thrown as {@link OrderFailure}.
 */
export async function sendUntilKnown<T>(send: () => Promise<T>, resend: boolean, alive: () => boolean = () => true): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await send() }
    catch (error) {
      const outcome = orderOutcome(error, resend || attempt > 0)
      if (outcome !== 'unknown' || !worthResending(error) || attempt >= resendWaitsMs.length || !alive()) throw new OrderFailure(error, outcome)
      await new Promise(resolve => setTimeout(resolve, resendWaitsMs[attempt]))
      if (!alive()) throw new OrderFailure(error, 'unknown')
    }
  }
}

/** The outcome and the original error of anything a send threw. */
export function orderFailure(error: unknown, resend: boolean): OrderFailure {
  return error instanceof OrderFailure ? error : new OrderFailure(error, orderOutcome(error, resend))
}
