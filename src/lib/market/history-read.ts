import { MarketRateLimitError } from './http'

function waitForVisibleRetry(deadline: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    function clear() {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      signal.removeEventListener('abort', abort)
    }
    function abort() { clear(); reject(signal.reason) }
    function check() {
      clearTimeout(timer)
      if (document.hidden) return
      const remaining = deadline - Date.now()
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 2_147_483_647))
      else { clear(); resolve() }
    }
    signal.throwIfAborted()
    signal.addEventListener('abort', abort, { once: true })
    document.addEventListener('visibilitychange', check)
    check()
  })
}

/** Keep the same initial read or pending page alive until capacity returns or the view unmounts. */
export async function readHistoryPage<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (;;) {
    signal.throwIfAborted()
    try { return await read() }
    catch (error) {
      if (!(error instanceof MarketRateLimitError)) throw error
      await waitForVisibleRetry(Math.max(Date.now() + 1000, error.retryAt), signal)
    }
  }
}
