import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../../lib/preferences-context'
import { useDocumentVersion } from '../../lib/auth/document-version'
import { memberDataPolicyVersion, signupDocumentPath } from '../../lib/policies/signup-documents'
import { DocumentVersionNotice } from '../../shared/site/DocumentVersionNotice'
import { signupAgeConfirmationRequired, signupEnabled } from './signup/agreements'
import { completeSignup } from '../../lib/auth/session'
import './signup/signup.css'

function Arrow() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

/** What the member data documents ask consent for beyond the account itself, said before the checkboxes. */
function MemberDataNotice() {
  return <section className="signup-points" aria-labelledby="signup-points-title">
    <h2 id="signup-points-title">동의하기 전에 확인해 주세요</h2>
    <dl>
      <div><dt>같은 대회 재참가 방지</dt><dd>끝나지 않은 대회에 참가하고 탈퇴하면, Google·카카오 회원번호를 비밀키로 바꾼 값을 그 대회가 끝나거나 취소될 때까지 보관하고 5일 이내에 삭제해요. 다시 가입해도 그 대회에는 참가할 수 없어요.</dd></div>
      <div><dt>이용정지 중 탈퇴한 회원의 재가입 제한</dt><dd>같은 방법으로 바꾼 값을 남은 정지 기간(최대 1년) 동안 보관하고, 그동안 재가입을 제한해요.</dd></div>
      <div><dt>접속 기록 3개월</dt><dd>계정 도용과 부정 이용을 확인하려고 가입·로그인·로그아웃·탈퇴 시각과 IP 주소를 3개월 동안 보관해요. 탈퇴하면 회원 식별자를 빼고 남은 기간만 보관해요.</dd></div>
      <div><dt>동의를 거부할 권리</dt><dd>동의하지 않을 수 있어요. 동의하지 않으면 회원가입을 할 수 없고 모의투자·대회·친구 기능을 쓸 수 없어요. 로그인 없이 공개 마켓은 볼 수 있어요.</dd></div>
    </dl>
  </section>
}

export function SignupPage({ preview = false, busy = false, error, onCancel }: { preview?: boolean; busy?: boolean; error?: string | null; onCancel: () => void | Promise<void> }) {
  const { theme } = usePreferences()
  const [terms, setTerms] = useState(false)
  const [collection, setCollection] = useState(false)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [notice, setNotice] = useState(false)
  const [pendingAction, setPendingAction] = useState<'signup' | 'cancel' | null>(null)
  const working = busy || pendingAction !== null
  const [versionChanged, setVersionChanged] = useState(false)
  const enabled = preview || signupEnabled
  const { documents, retry } = useDocumentVersion()
  const documentVersion = documents.status === 'known' ? documents.version : null
  const allRef = useRef<HTMLInputElement>(null)
  const all = terms && collection
  const eligible = !signupAgeConfirmationRequired || ageConfirmed
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = terms !== collection }, [terms, collection, documentVersion])
  return <div className="signup-shell grid-rows-[auto_1fr_auto] [background:var(--signup-paper)]">
    <a className="skip-link fixed z-100 bg-accent text-accent-foreground" href="#signup-main">본문으로 건너뛰기</a>
    <header className="signup-header justify-between">
      <Link to="/" aria-label="오르네 홈"><img src="/assets/brand/on-family/orne_symbol_color_1024.png" width="32" height="32" alt="" /><img src={`/assets/brand/logo-${theme}.svg`} width="86" height="34" alt="오르네" /></Link>
    </header>
    <main id="signup-main" className="signup-main" aria-labelledby="signup-title">
      <div className="signup-heading">
        <p className="signup-eyebrow">회원가입</p>
        <h1 id="signup-title">시작하기 전에<br />확인해 주세요</h1>
        <p className="signup-intro">가입하면 고정 닉네임이 자동으로 정해져요.</p>
      </div>
      {documents.status !== 'known' ? <DocumentVersionNotice status={documents.status} onRetry={retry} /> : <form onSubmit={async event => {
        event.preventDefault()
        if (!documentVersion || !all || !eligible || working || !enabled || versionChanged) return
        if (preview) { setNotice(true); return }
        setPendingAction('signup')
        try {
          if (await completeSignup({ documentVersion, termsAccepted: terms, collectionAccepted: collection, ...(signupAgeConfirmationRequired && ageConfirmed ? { ageConfirmed: true } : {}) }) === 'documents-changed') { setTerms(false); setCollection(false); setAgeConfirmed(false); setVersionChanged(true) }
        } finally { setPendingAction(null) }
      }}>
        {documents.version === memberDataPolicyVersion && <MemberDataNotice />}
        <fieldset disabled={working || !enabled || versionChanged}>
          <legend className="sr-only">가입 필수 약관 동의</legend>
          {signupAgeConfirmationRequired && <label className="signup-select-all flex cursor-pointer items-center gap-3">
            <input type="checkbox" required checked={ageConfirmed} onChange={event => setAgeConfirmed(event.target.checked)} />
            <span>만 14세 이상입니다</span>
          </label>}
          <label className="signup-select-all flex cursor-pointer items-center gap-3">
            <input ref={allRef} type="checkbox" checked={all} onChange={event => { setTerms(event.target.checked); setCollection(event.target.checked); setNotice(false) }} />
            <span>아래 항목에 모두 동의해요</span>
          </label>
          <div className="signup-agreements">
            <div className="signup-agreement-row flex items-center">
              <label><input type="checkbox" required checked={terms} onChange={event => { setTerms(event.target.checked); setNotice(false) }} /><span><small>필수</small>{' '}이용약관 동의</span></label>
              <a className="signup-read h-11 w-11 shrink-0 justify-center" aria-label="이용약관 읽기" href={signupDocumentPath('terms', documents.version)} target="_blank" rel="noopener"><Arrow /></a>
            </div>
            <div className="signup-agreement-row flex items-center">
              <label><input type="checkbox" required checked={collection} onChange={event => { setCollection(event.target.checked); setNotice(false) }} /><span><small>필수</small>{' '}개인정보 수집·이용 동의</span></label>
              <a className="signup-read h-11 w-11 shrink-0 justify-center" aria-label="개인정보 수집·이용 안내 읽기" href={signupDocumentPath('privacy-collection', documents.version)} target="_blank" rel="noopener"><Arrow /></a>
            </div>
          </div>
        </fieldset>
        <p className="signup-privacy">개인정보를 어떻게 관리하는지 궁금하다면<br /><a href={signupDocumentPath('privacy', documents.version)} target="_blank" rel="noopener">개인정보 처리방침<Arrow /></a>을 확인해 주세요.</p>
        <button type="submit" className="signup-submit h-14 w-full justify-between" aria-busy={pendingAction === 'signup'} disabled={!all || !eligible || working || !enabled || versionChanged}>{pendingAction === 'signup' ? '가입하는 중…' : '동의하고 가입하기'}<Arrow /></button>
        {!enabled && <p className="signup-notice" role="status">현재 신규 가입을 받고 있지 않아요.</p>}
        {versionChanged && <button type="button" className="mt-3 underline" onClick={() => window.location.reload()}>새로고침</button>}
        {error && <p className="signup-notice" role="alert">{error}</p>}
        {notice && <p className="signup-notice" role="status">가입을 완료하지 못했어요.</p>}
      </form>}
      <div className="signup-cancel text-center">{preview ? <Link to="/login">로그인으로 돌아가기</Link> : <button type="button" disabled={working} aria-busy={pendingAction === 'cancel'} onClick={async () => {
        if (working) return
        setPendingAction('cancel')
        try { await onCancel() } finally { setPendingAction(null) }
      }}>가입하지 않고 나가기{pendingAction === 'cancel' && <span aria-hidden="true" className="ml-2 h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" />}</button>}</div>
    </main>
    <footer className="signup-footer text-center">© {new Date().getFullYear()} 오르네</footer>
  </div>
}
