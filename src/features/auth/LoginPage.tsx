import { useState } from 'react'
import { Link } from 'react-router-dom'
import { contactEmail, contactMailto } from '../../lib/contact'
import { usePreferences } from '../../lib/preferences-context'
import { WithdrawalDialog } from '../account/WithdrawalDialog'
import { signupAgeConfirmationRequired } from './signup/agreements'
import './login-page.css'

export function LoginPage({ onSignIn, busy = false, error = null, notice, onLeaveSuspended }: { onSignIn: (provider: 'kakao' | 'google') => void; busy?: boolean; error?: string | null; notice?: string
  /** Given for a suspended member who may ask for withdrawal; called when they do not go on. */
  onLeaveSuspended?: () => void }) {
  const { theme } = usePreferences()
  const [pendingProvider, setPendingProvider] = useState<'kakao' | 'google' | null>(null)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const canSignIn = !busy && (!signupAgeConfirmationRequired || ageConfirmed)
  const isPending = (provider: 'kakao' | 'google') => busy && pendingProvider === provider
  const signIn = (provider: 'kakao' | 'google') => { if (canSignIn) { setPendingProvider(provider); onSignIn(provider) } }

  return <div className="login-shell grid-rows-[1fr_auto]">
    <a className="skip-link fixed z-100 bg-accent text-accent-foreground" href="#login-main">본문으로 건너뛰기</a>
    <main id="login-main" className="login-page flex items-center justify-center" aria-labelledby="login-title">
    <div className="w-full max-w-[360px] text-center">
      <h1 id="login-title" className="m-0">
        <span className="sr-only">오르네 로그인</span>
        <span className="login-wordmark justify-center gap-3" aria-hidden="true">
          <img src={theme === 'dark' ? '/assets/brand/on-family/orne_symbol_color_dark_background_1024.png' : '/assets/brand/on-family/orne_symbol_color_1024.png'} width="44" height="44" alt="" />
          <img src={`/assets/brand/logo-${theme}.svg`} width="128" height="50" alt="" />
        </span>
      </h1>
      <p className="login-description mt-3 text-[15px] leading-6">모의매매로 연습하고 내 수익률을 확인하세요</p>

      <div className="mt-6 flex flex-col gap-3">
        {signupAgeConfirmationRequired && <label className="mx-auto inline-flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={ageConfirmed} disabled={busy} onChange={event => setAgeConfirmed(event.target.checked)} />
          만 14세 이상입니다
        </label>}
        <button type="button" disabled={!canSignIn} className="social-login social-login-kakao relative h-13 w-full justify-center gap-3 [background:var(--orne-kakao)]" onClick={() => signIn('kakao')} aria-busy={isPending('kakao')} aria-label="카카오 로그인">
          <img src="/assets/auth/kakao-login.svg" width="224" height="46" alt="카카오 로그인" />
          {isPending('kakao') && <span className="social-login-spinner absolute right-4.5 h-4 w-4" aria-hidden="true" />}
        </button>
        <button type="button" disabled={!canSignIn} className="social-login social-login-google relative h-13 w-full justify-center gap-3 [background:var(--orne-paper)]" onClick={() => signIn('google')} aria-busy={isPending('google')}>
          <img src="/assets/auth/google-g.png" width="20" height="20" alt="" />
          <span>Google로 로그인</span>
          {isPending('google') && <span className="social-login-spinner absolute right-4.5 h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {notice && <p role="status" className="mt-4 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
      {onLeaveSuspended && <button type="button" className="mt-2 inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline" onClick={() => setWithdrawing(true)}>탈퇴 요청하기</button>}
      <Link to="/" className="login-browse mt-5 inline-flex min-h-11 items-center text-sm font-medium">로그인 없이 둘러보기</Link>
    </div>
    </main>
    {onLeaveSuspended && withdrawing && <WithdrawalDialog suspended onClose={() => { setWithdrawing(false); onLeaveSuspended() }} />}
    <footer className="login-footer p-[20px_28px_24px] text-center">
      <nav aria-label="정책 및 문의"><Link to="/terms">이용약관</Link><Link to="/privacy">개인정보 처리방침</Link><a href={contactMailto} title={contactEmail}>문의</a></nav>
      <small>© {new Date().getFullYear()} 오르네</small>
    </footer>
  </div>
}
