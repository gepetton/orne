import { useEffect, useState } from 'react'
import { memberApi, MemberApiError } from '../account/api'
export type RegistryRecord = { entity: string; id: string; version: number; data: Record<string, string | number | boolean | null> }
export type AdminPage<T> = { items: T[]; nextCursor: string | number | null }
const messages: Record<string, string> = {
  SITE_MAINTENANCE_VERSION_CONFLICT: '점검 설정이 다른 작업에서 변경됐습니다. 최신 상태를 확인한 뒤 다시 시도하세요.',
  COMPETITION_NOT_DRAFT: '초안 대회에만 상품을 추가할 수 있습니다.',
  SPOT_RULE_ALREADY_FROZEN: '이미 등록된 상품 규칙은 변경할 수 없습니다.',
  REGISTRY_VERSION_CONFLICT: '다른 작업에서 변경했습니다. 목록을 새로고침한 뒤 다시 수정하세요.',
  ADMIN_VERSION_CONFLICT: '대회 설정이 변경됐습니다. 최신 내용을 다시 확인하세요.',
  PERSONAL_PRODUCT_VERSION_CONFLICT: '개인매매 상품이 다른 작업에서 변경됐습니다. 등록 내용을 다시 확인하세요.',
  SIMULATION_CONTRACT_UNVERIFIED: '계약 단위가 검증되지 않아 등록할 수 없습니다.',
  SIMULATION_USAGE_UNRESOLVED: '모의체결에 필요한 원천 권한을 확인해야 합니다.',
  SIMULATION_QUOTE_STALE: '호가가 오래됐습니다. 새 호가 수집 후 다시 확인하세요.',
  REGISTRY_ALREADY_EXISTS: '이미 등록된 ID입니다.', REGISTRY_DEFINITION_IN_USE: '사용 중인 항목의 정의는 변경할 수 없습니다.',
  MEMBER_WITHDRAWN: '탈퇴한 회원은 이 화면에서 복구할 수 없습니다.', EXCLUDED_SOURCE: '제외된 데이터 원천입니다.',
  SOURCE_RETIRED: '수집을 종료한 원천입니다.', POLICY_REVIEW_REQUIRED: '이용 근거와 권한을 검토한 뒤 정책을 수정하세요.',
  BUDGET_SCOPE_IMMUTABLE: '기존 예산의 제공처·범위·기간·단위는 변경할 수 없습니다.',
  MONTHLY_LINEUP_CHANGED: '서버의 고정 종목 목록이 바뀌었습니다. 목록을 다시 확인하세요.',
  MONTHLY_LINEUP_CONFLICT: '고정 목록에 없는 상품이 이미 등록돼 있어 진행할 수 없습니다.',
  MONTHLY_LINEUP_REQUIRED: '월간 대회의 상품은 월간 대회 승인에서 고정 목록으로 등록하세요.',
  MONTHLY_COMPETITION_REQUIRED: '월간 대회에서만 할 수 있는 작업입니다.',
  MONTHLY_COMMAND_CONFLICT: '미리보기 이후 대회 내용이 바뀌었거나 승인 조건이 맞지 않습니다. 미리보기부터 다시 확인하세요.',
  MONTHLY_APPROVAL_REQUIRED: '월간 대회는 월간 대회 승인으로 공개해야 합니다.',
  MONTHLY_PUBLICATION_AUTOMATIC: '이미 승인된 대회입니다. 정한 시각에 서버가 공개합니다.',
  MONTHLY_ALREADY_APPROVED: '이미 승인된 대회라 이름과 설정을 바꿀 수 없습니다.',
  MONTHLY_INITIAL_CAPITAL_MUST_BE_100M_KRW: '월간 대회 시작금은 1억 원(100000000)으로만 만들 수 있습니다. 원화 시작금을 확인하세요.',
  CHAT_MESSAGE_HELD: '가려진 글입니다. 다시 보이기나 글 삭제로 처리하세요.',
  CHAT_MESSAGE_DELETED: '이미 삭제된 글입니다.',
  FINAL_VALUATION_REQUIRED: '종료 평가 방식이 등록되지 않았습니다. 고정 종목 목록부터 등록하세요.',
  EXIT_RULE_REQUIRED: '손절·익절 규칙이 등록되지 않았습니다. 종목 목록을 다시 등록해 주세요.',
}
export function adminCodeMessage(code: string) { return messages[code] ? `${messages[code]} (${code})` : code }
export function adminError(error: unknown) {
  if (error instanceof MemberApiError) {
    if (messages[error.code]) return adminCodeMessage(error.code)
    if (error.status === 401) return '로그인이 만료됐습니다. 다시 로그인하세요.'
    if (error.status === 403) return '관리자 권한이 없습니다.'
    if (error.status === 404) return '관리자 API가 비활성이거나 요청한 항목이 없습니다.'
    return `서버가 요청을 처리하지 못했습니다. (${error.code})`
  }
  return '응답을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.'
}
export function useAdminRead<T>(path: string | null, revision = 0, pollMs = 0) {
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key: '' })
  const key = `${path}:${revision}:${retry}`
  useEffect(() => {
    if (!path) return
    const endpoint = `/admin${path}`
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    async function load() {
      if (running || controller.signal.aborted || (pollMs > 0 && document.hidden)) return
      clearTimeout(timer)
      running = true
      try {
        const data = await memberApi<T>(endpoint, { signal: controller.signal })
        if (!controller.signal.aborted) setState({ key, data })
      } catch (error) {
        if (!controller.signal.aborted) setState({ key, error })
      } finally {
        running = false
        if (pollMs > 0 && !controller.signal.aborted && !document.hidden) timer = setTimeout(() => { void load() }, pollMs)
      }
    }
    const visibility = () => {
      if (document.hidden) clearTimeout(timer)
      else void load()
    }
    if (pollMs > 0) document.addEventListener('visibilitychange', visibility)
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [key, path, pollMs])
  const current = state.key === key ? state : undefined
  return { data: current?.data, error: current?.error, loading: !!path && !current, retry: () => setRetry(v => v + 1) }
}
export function adminValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? '예' : '아니요'
  return String(value)
}
export function adminTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '—'
}
// Groups the integer digits of an exact number or decimal string for display. The digits themselves are never rounded or converted.
export function adminAmount(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  const text = String(value), match = text.match(/^([-+]?)(\d+)(\.\d+)?$/)
  return match?.[2] ? `${match[1] ?? ''}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}` : text
}
