import { Suspense, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import './feature-login-gate.css'

type Feature = 'calendar' | 'practice' | 'arena'
const descriptions: Record<Feature, string> = {
  calendar: '주요 경제 일정을 확인하세요',
  practice: '직접 사고팔며 투자 판단을 확인하세요',
  arena: '친구·AI 봇과 수익률을 겨뤄보세요',
}

export function FeatureLoginGate({ feature, signedIn, pending, children, background }: {
  feature: Feature; signedIn: boolean; pending: boolean; children: ReactNode; background?: ReactNode
}) {
  const { pathname, search, hash } = useLocation()
  if (signedIn && !pending) return children
  return <section className="feature-login-gate" data-feature={feature} aria-label={`${feature === 'calendar' ? '경제 캘린더' : feature === 'practice' ? '모의매매' : 'Arena'} 로그인 안내`}>
    <div className="feature-login-preview pointer-events-none select-none" inert aria-hidden="true">
      <Suspense fallback={null}>{background ?? children}</Suspense>
    </div>
    <div className="feature-login-overlay fixed z-[25]">
      <div className="feature-login-veil absolute inset-0" aria-hidden="true" />
      <div className="feature-login-content absolute inset-0 flex flex-col items-center justify-center text-center text-(--orne-paper)">
        {pending ? <div role="status" className="feature-login-pending flex h-12 w-12 items-center justify-center">
          <span className="feature-login-spinner block h-6 w-6 motion-safe:animate-spin" aria-hidden="true" />
          <span className="sr-only">로그인 상태 확인 중</span>
        </div> : <div className="feature-login-panel">
          <h1>로그인 후 이용하세요</h1>
          <p>{descriptions[feature]}</p>
          <Link className="feature-login-button inline-flex h-11 min-w-40 items-center justify-center text-sm font-semibold transition-colors" to="/login" state={{ returnTo: pathname + search + hash }}>로그인</Link>
        </div>}
      </div>
    </div>
  </section>
}

