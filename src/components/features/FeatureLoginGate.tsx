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
    <div className="feature-login-preview" inert aria-hidden="true">
      <Suspense fallback={null}>{background ?? children}</Suspense>
    </div>
    <div className="feature-login-overlay">
      <div className="feature-login-veil" aria-hidden="true" />
      <div className="feature-login-content">
        {pending ? <div role="status" className="feature-login-pending">
          <span className="feature-login-spinner" aria-hidden="true" />
          <span className="sr-only">로그인 상태 확인 중</span>
        </div> : <div className="feature-login-panel">
          <h1>로그인 후 이용하세요</h1>
          <p>{descriptions[feature]}</p>
          <Link className="feature-login-button" to="/login" state={{ returnTo: pathname + search + hash }}>로그인</Link>
        </div>}
      </div>
    </div>
  </section>
}

