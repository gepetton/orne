/** Retry-After is either whole seconds or an HTTP date. */
export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  const value = header?.trim()
  if (!value) return undefined
  if (/^\d+$/.test(value)) {
    const delay = Number(value) * 1000
    return Number.isSafeInteger(delay) ? delay : undefined
  }
  if (!/^[a-z]{3},? /i.test(value) && !/^[a-z]+, /i.test(value)) return undefined
  const end = Date.parse(value)
  return Number.isFinite(end) ? Math.max(0, end - now) : undefined
}
