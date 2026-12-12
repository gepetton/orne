import type { Session } from '@supabase/supabase-js'
import { apiOrigin, authClient, authStorageKey } from './client'
import { freshAccountAfterWithdrawal, type SignupConsent } from './signup-contract'

export type LoginProvider = 'google' | 'kakao'
export type MemberSession = { member: { id: string; createdAt: string; lastLoginAt: string }; provider: LoginProvider }
type State = { loading: boolean; busy: boolean; user: MemberSession | null; needsSignup: boolean; needsRejoin: boolean; error: string | null }
let state: State = { loading: true, busy: false, user: null, needsSignup: false, needsRejoin: false, error: null }
const subscribers = new Set<() => void>()
let bootstrap: Promise<void> | undefined
let generation = 0
let ready = false
const returnKey = 'orne:auth:return'
export const authStore = {
  subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener) } },
  getSnapshot() { return state },
}
function update(patch: Partial<State>) { state = { ...state, ...patch }; subscribers.forEach(fn => fn()) }
export function safeLoginReturn(value: unknown): string {
  return typeof value === 'string' && /^\/(me(?:\/(?:overview|account))?|friends|practice|calendar(?:\/[^/?#\\]+)?|competitions(?:\/trade)?|admin(?:\/(?:members|catalog|sources|usage|competitions|finance|bots|activity))?)([?#]|$)/.test(value) && !value.includes('\\') ? value : '/'
}
export function savedLoginReturn(): string {
  try { return safeLoginReturn(sessionStorage.getItem(returnKey)) } catch { return '/' }
}
class AuthFailure extends Error {
  status: number
  constructor(code: string, status: number) { super(code); this.status = status }
}
function message(error: unknown): string {
  if (error instanceof AuthFailure) {
    if (error.message === 'FEATURE_CLOSED') return '로그인과 회원 기능은 준비 중이에요.'
    if (error.message === 'SIGNUP_NOT_AVAILABLE') return '현재 신규 가입을 받고 있지 않아요.'
    if (error.message === 'SIGNUP_CONSENT_REQUIRED') return '필수 약관에 모두 동의해 주세요.'
    if (error.message === 'SIGNUP_AGE_CONFIRMATION_REQUIRED') return '가입하려면 만 14세 이상임을 확인해 주세요.'
    if (error.message === 'REJOIN_FRESH_AUTH_REQUIRED') return '다시 로그인한 뒤 가입해 주세요.'
    if (error.message === 'SIGNUP_DOCUMENTS_CHANGED') return '약관이 변경됐어요. 페이지를 새로고침한 뒤 다시 확인해 주세요.'
    if (error.status === 429) return '요청이 많아요. 잠시 후 다시 시도해주세요.'
    if (error.message === 'MEMBER_WITHDRAWN') return '탈퇴한 계정이에요. 재가입 절차가 필요해요.'
    if (error.message === 'MEMBER_SUSPENDED') return '이용이 제한된 계정이에요. 문의하기를 이용해주세요.'
    if (error.status === 401) return '로그인이 만료되었어요. 다시 로그인해주세요.'
    if (error.status === 503) return '로그인 서비스를 준비 중이에요. 잠시 후 다시 시도해주세요.'
  }
  return '로그인을 확인하지 못했어요. 연결 상태를 확인하고 다시 시도해주세요.'
}
async function apiCall(path: string, method = 'GET', token?: string, body?: unknown): Promise<unknown> {
  if (!apiOrigin) throw new Error('API configuration unavailable')
  const response = await fetch(`${apiOrigin}/api/v1${path.startsWith('/') ? path : `/auth/${path}`}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new AuthFailure(typeof body.code === 'string' ? body.code : 'AUTH_ERROR', response.status)
  }
  return response.status === 204 ? null : response.json()
}
function memberSession(value: unknown): MemberSession {
  const data = value as MemberSession
  if (!data?.member || typeof data.member.id !== 'string' || !['google', 'kakao'].includes(data.provider)
    || !Number.isFinite(Date.parse(data.member.lastLoginAt))) throw new Error('Invalid session response')
  return data
}
async function forgetLocalSession() {
  if (!authClient) return
  await authClient.auth.signOut({ scope: 'local' }).catch(() => undefined)
  // Clear persisted credentials even if the upstream logout is temporarily unavailable.
  localStorage.removeItem(authStorageKey)
  localStorage.removeItem(`${authStorageKey}-code-verifier`)
}
async function validate(session: Session | null, register = false) {
  const version = ++generation
  if (!session) { update({ user: null, needsSignup: false, needsRejoin: false, loading: false }); return }
  try {
    // Existing-member login is separate from explicit signup with versioned consent.
    let user = memberSession(await apiCall('me', 'GET', session.access_token))
    if (register) user = memberSession(await apiCall('session', 'POST', session.access_token))
    if (version === generation) { update({ user, needsSignup: false, needsRejoin: false, error: null, loading: false }) }
  } catch (error) {
    if (version !== generation) return
    if (error instanceof AuthFailure && error.status === 404 && error.message === 'MEMBER_NOT_REGISTERED') {
      update({ user: null, needsSignup: true, needsRejoin: false, error: null, loading: false })
      return
    }
    if (error instanceof AuthFailure && error.message === 'MEMBER_WITHDRAWN') {
      update({ user: null, needsSignup: freshAccountAfterWithdrawal, needsRejoin: !freshAccountAfterWithdrawal, error: null, loading: false })
      return
    }
    update({ user: null, needsSignup: false, needsRejoin: false, error: message(error), loading: false })
    // A closed account area admits operators only; anyone else drops the provider session too.
    if (error instanceof AuthFailure && ([401, 403].includes(error.status) || error.message === 'FEATURE_CLOSED')) await forgetLocalSession()
  }
}
export function initializeAuth() {
  if (bootstrap) return bootstrap
  bootstrap = (async () => {
    // Never promote the old UI preview flag into an authenticated session.
    sessionStorage.removeItem('orne:demo-signed-in')
    sessionStorage.removeItem('orne:demo-login')
    if (!authClient) { update({ loading: false }); return }
    authClient.auth.onAuthStateChange((event, session) => {
      if (!ready) return
      if (event === 'SIGNED_OUT') { generation++; update({ user: null, needsSignup: false, needsRejoin: false, loading: false }) }
      else if (!state.busy && (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')) {
        // Leave the Supabase callback before making asynchronous auth calls.
        const version = generation
        setTimeout(() => { if (version === generation && !state.busy) void validate(session) }, 0)
      }
    })
    try {
      const callback = location.pathname === '/auth/callback'
      const params = new URLSearchParams(location.search)
      const code = params.get('code')
      if (callback) {
        history.replaceState(null, '', '/auth/callback')
        if (params.has('error') || !code) throw new Error('OAuth cancelled or missing code')
        const { data, error } = await authClient.auth.exchangeCodeForSession(code)
        if (error || !data.session) throw new Error('OAuth exchange failed')
        await validate(data.session, true)
      } else {
        const { data, error } = await authClient.auth.getSession()
        if (error) throw error
        await validate(data.session)
      }
    } catch (error) { update({ user: null, loading: false, error: message(error) }) }
    finally { ready = true }
  })().catch(() => { update({ loading: false, user: null, error: '브라우저 저장소를 사용할 수 없어요. 저장소 설정을 확인해주세요.' }) })
  return bootstrap
}
export async function startLogin(provider: LoginProvider, returnTo: string) {
  if (state.busy) return
  if (!authClient) { update({ error: '로그인 연결 설정을 준비 중이에요.' }); return }
  update({ busy: true, error: null })
  try {
    sessionStorage.setItem(returnKey, safeLoginReturn(returnTo))
    const { error } = await authClient.auth.signInWithOAuth({ provider, options: {
      redirectTo: `${location.origin}/auth/callback`,
      ...(provider === 'kakao' ? { queryParams: { scope: 'profile_nickname profile_image' } } : {}),
    } })
    if (error) throw error
  } catch (error) { update({ busy: false, error: message(error) }) }
}
export async function completeSignup(consent: SignupConsent): Promise<'complete' | 'documents-changed' | 'failed'> {
  if (!authClient || state.busy || !state.needsSignup) return 'failed'
  if (!consent.termsAccepted || !consent.collectionAccepted) {
    update({ error: '필수 약관에 모두 동의해 주세요.' }); return 'failed'
  }
  const version = ++generation
  update({ busy: true, error: null })
  try {
    const { data, error } = await authClient.auth.getSession()
    if (error || !data.session) throw new AuthFailure('AUTH_SESSION_REQUIRED', 401)
    const user = memberSession(await apiCall('signup', 'POST', data.session.access_token, consent))
    if (version !== generation) return 'failed'
    update({ user, needsSignup: false, needsRejoin: false, loading: false, error: null })
    return 'complete'
  } catch (error) {
    if (version !== generation) return 'failed'
    update({ error: error instanceof AuthFailure ? message(error) : '가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.' })
    if (error instanceof AuthFailure && error.status === 401) { update({ busy: false }); await forgetLocalSession() }
    return error instanceof AuthFailure && error.message === 'SIGNUP_DOCUMENTS_CHANGED' ? 'documents-changed' : 'failed'
  } finally { if (version === generation) update({ busy: false }) }
}
export async function logout() {
  if (!authClient || state.busy) return
  generation++
  update({ busy: true, user: null, error: null })
  let errorMessage: string | null = null
  try {
    const { data } = await authClient.auth.getSession()
    if (data.session && !state.needsSignup && !state.needsRejoin) await apiCall('logout', 'POST', data.session.access_token)
  } catch { errorMessage = '이 브라우저에서는 로그아웃했지만 서버 세션 종료를 확인하지 못했어요.' }
  finally {
    await forgetLocalSession().catch(() => undefined)
    generation++
    update({ busy: false, user: null, needsSignup: false, needsRejoin: false, error: errorMessage })
  }
}

// A withdrawn identity can only return through an explicit action. The API enforces fresh OAuth.
export async function completeRejoin(): Promise<boolean> {
  if (!authClient || state.busy || !state.needsRejoin) return false
  const version = ++generation
  update({ busy: true, error: null })
  try {
    const { data, error } = await authClient.auth.getSession()
    if (error || !data.session) throw new AuthFailure('AUTH_SESSION_REQUIRED', 401)
    const user = memberSession(await apiCall('rejoin', 'POST', data.session.access_token))
    if (version !== generation) return false
    update({ user, needsSignup: false, needsRejoin: false, loading: false })
    return true
  } catch (error) {
    if (version !== generation) return false
    if (error instanceof AuthFailure && error.status === 401) {
      await forgetLocalSession().catch(() => undefined)
      update({ busy: false, user: null, needsSignup: false, needsRejoin: false, error: '다시 로그인한 뒤 재가입을 확인해 주세요.' })
    } else update({ error: '재가입을 완료하지 못했어요. 다시 시도하거나 문의해 주세요.' })
    return false
  } finally { if (version === generation) update({ busy: false }) }
}

export async function withdrawAccount(checkOnly = false): Promise<'complete' | 'unconfirmed' | 'active'> {
  if (!authClient || state.busy || !state.user) throw new Error('AUTH_REQUIRED')
  const version = ++generation
  update({ busy: true, error: null })
  try {
    const { data, error } = await authClient.auth.getSession()
    if (error || !data.session || version !== generation) throw new Error('AUTH_REQUIRED')
    let confirmed = false
    if (!checkOnly) {
      try { await apiCall('/me/withdrawal', 'POST', data.session.access_token); confirmed = true }
      catch (error) { confirmed = error instanceof AuthFailure && error.message === 'MEMBER_WITHDRAWN' }
    }
    if (!confirmed) {
      try { await apiCall('me', 'GET', data.session.access_token); return 'active' }
      catch (error) { confirmed = error instanceof AuthFailure && error.message === 'MEMBER_WITHDRAWN' }
    }
    if (version !== generation) throw new Error('ACCOUNT_CHANGED')
    if (!confirmed) return 'unconfirmed'
    await forgetLocalSession().catch(() => undefined)
    update({ busy: false, user: null, needsSignup: false, needsRejoin: false, error: null })
    return 'complete'
  } finally { if (version === generation) update({ busy: false }) }
}
