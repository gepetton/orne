import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { contactEmail, contactMailto } from '../../lib/contact'
import { priceSourcesPath, priceSourcesTitle } from '../../lib/policy-content'
import './site-footer.css'

function FxSourceLink() {
  return <a href="https://exchangerate.dev" target="_blank" rel="noreferrer">Rates by Exchangerate.dev</a>
}

export function SiteFooter({ children, inert = false, homeFx = false, domesticFx = false }: { children?: ReactNode; inert?: boolean; homeFx?: boolean; domesticFx?: boolean }) {
  const contact = <a href={contactMailto} title={contactEmail}>문의</a>
  const copyright = <small>© {new Date().getFullYear()} 오르네</small>
  return <footer className="site-footer mt-0 border-t-0" aria-label="오르네 서비스 안내" inert={inert} aria-hidden={inert || undefined}>
    <div className="site-footer-inner mx-auto max-w-300">
      <div className="site-footer-notice max-w-212.5 text-(--footer-muted,var(--orne-text-66))">
        <p>종목 가격은 해외 파생상품 거래소의 호가로 계산한 추정가이며, 한국거래소(KRX) 시세가 아닙니다. 정확한 시세는 증권사에서 확인하세요.</p>
        <p className="mt-1">모든 정보는 참고용이며 투자 권유가 아닙니다. 투자 결정과 손익의 책임은 본인에게 있습니다.</p>
        {(homeFx || domesticFx) && <p className="site-footer-fx"><FxSourceLink />{homeFx && ' 15분 지연'}</p>}
      </div>
      <div className="site-footer-bottom flex-wrap items-center justify-between text-left">
        <nav className="site-footer-policies items-center text-(--footer-muted,var(--orne-text-66))" aria-label={children ? '정책' : '정책 및 지원'}>
          <Link className="site-footer-privacy" to="/privacy">개인정보 처리방침</Link>
          <Link to="/terms">이용약관</Link>
          <Link to="/disclaimer">면책 안내</Link>
          <Link to={priceSourcesPath}>{priceSourcesTitle}</Link>
          {!children && contact}
        </nav>
        {children ? <div className="site-footer-service shrink-0 grow basis-auto items-center gap-4 text-(--footer-muted,var(--orne-text-66)) [@media(max-width:767px)]:gap-3.5">
          <span className="site-footer-links flex items-center gap-4">{contact}{children}</span>
          {copyright}
        </div> : copyright}
      </div>
    </div>
  </footer>
}
