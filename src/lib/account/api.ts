import { apiOrigin, authClient } from '../auth/client'
import { authStore } from '../auth/session'
import { retryAfterMs } from '../retry-after'

export class MemberApiError extends Error {
  status: number
  code: string
  /** How long the server asked to wait, when it said so. */
  retryMs: number | undefined
  constructor(status: number, code: string, retryMs?: number) { super(code); this.status = status; this.code = code; this.retryMs = retryMs }
}
export function memberError(error: unknown): string {
  if (error instanceof MemberApiError) {
    const messages: Record<string, string> = {
      FRIEND_NICKNAME_REQUIRED: '계정의 닉네임을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
      FRIEND_PENDING_LIMIT: '보낸 요청이 많아요. 기존 요청을 정리한 뒤 다시 시도해 주세요.',
      FRIEND_REQUEST_NOT_PENDING: '이미 처리된 요청이에요. 목록을 새로고침해 주세요.',
      ALREADY_FRIENDS: '이미 친구인 사용자예요.',
    }
    const message = messages[error.code]
    if (message) return message
    if (error.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.'
    if (error.status === 403) return '이 계정으로 이용할 수 없어요.'
    if (error.status === 404) return '항목을 찾을 수 없어요. 목록을 새로고침해 주세요.'
    if (error.status === 429) return '요청이 많아요. 잠시 후 다시 시도해 주세요.'
  }
  return '정보를 불러오거나 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
}
export async function memberApi<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const memberId = authStore.getSnapshot().user?.member.id
  if (!apiOrigin || !authClient || !memberId) throw new MemberApiError(401, 'AUTH_REQUIRED')
  const { data, error } = await authClient.auth.getSession()
  if (error || !data.session || memberId !== authStore.getSnapshot().user?.member.id) throw new MemberApiError(401, 'AUTH_REQUIRED')
  const response = await fetch(`${apiOrigin}/api/v1${path}`, {
    method: options.method || 'GET', credentials: 'omit', cache: 'no-store',
    signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${data.session.access_token}`, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
  if (memberId !== authStore.getSnapshot().user?.member.id) throw new MemberApiError(401, 'ACCOUNT_CHANGED')
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    throw new MemberApiError(response.status, typeof problem.code === 'string' ? problem.code : 'API_ERROR', retryAfterMs(response.headers.get('Retry-After')))
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}
