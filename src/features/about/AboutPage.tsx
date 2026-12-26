import { useEffect, useRef, useState } from 'react'
import { FeaturePhone } from './FeaturePhone'
import { AboutFaq } from './AboutFaq'
import { HeroVideo } from './HeroVideo'
import { Link } from 'react-router-dom'
import { SiteFooter } from '../../shared/site/SiteFooter'
import { PageScrollbar } from '../../shared/ui/PageScrollbar'
import { Icon } from '../../shared/ui/ui'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import { arenaPath } from '../../lib/site/page-paths'
import './about.css'
import './about-mobile.css'

const brand = '/assets/brand/on-family/orne_symbol_color_1024.png'

function EntryButtons({ header = false }: { header?: boolean }) {
  return <div className="l2-entry flex flex-wrap items-center justify-center gap-3">
    <Link to="/" className={`l2-button l2-button-primary inline-flex items-center justify-center whitespace-nowrap ${header ? 'md:min-h-8 md:rounded-md md:px-3 md:hover:transform-none' : ''}`}>바로 시작하기</Link>
  </div>
}

export default function AboutPage() {
  // Closed areas drop out of the introduction until they open; the market story stays.
  const { practice, arena } = useSiteFeatures()
  const root = useRef<HTMLDivElement>(null)
  const [headerHidden, setHeaderHidden] = useState(false)
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const updateHeader = () => {
      const y = window.scrollY
      setHeaderHidden(hidden => y > 96 ? true : y < 64 ? false : hidden)
    }
    updateHeader()
    window.addEventListener('scroll', updateHeader, { passive: true })
    return () => window.removeEventListener('scroll', updateHeader)
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = () => setMotion(!preference.matches)
    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  useEffect(() => {
    const page = root.current
    if (!page) return
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      entry.target.classList.toggle('l2-in-view', entry.isIntersecting)
      if (entry.isIntersecting) entry.target.classList.add('l2-seen')
    }), { threshold: .18 })
    page.querySelectorAll('[data-scene]').forEach(scene => observer.observe(scene))
    return () => observer.disconnect()
  }, [])

  return <div ref={root} className="about-page isolate text-(--l2-ink) [--l2-blue:var(--orne-text-76)] [--l2-ink:var(--orne-brand-graphite)] [--l2-navy:var(--orne-surface-39)] [background:var(--orne-paper)]" data-theme="light" data-motion={motion ? 'on' : 'off'} lang="ko">
    <a href="#l2-main" className="l2-skip fixed z-100 [background:var(--orne-paper)]">본문으로 건너뛰기</a>
    <header className="l2-header fixed z-20 flex w-full items-center justify-between [background:color-mix(in_srgb,var(--orne-surface-64)_5%,transparent)] md:h-13" data-hidden={headerHidden} inert={headerHidden}>
      <Link to="/" aria-label="오르네 홈" className="l2-brand flex items-center"><img className="md:size-6" src={brand} width="35" height="35" alt=""/><img className="md:h-5 md:w-auto" src="/assets/brand/logo-dark.svg" width="82" height="32" alt="오르네"/></Link>
      <EntryButtons header />
    </header>
    <main id="l2-main" tabIndex={-1}>
      <section className="l2-film-hero relative h-[calc(100svh-48px)] min-h-150 overflow-hidden [background:var(--orne-surface-64)]" aria-labelledby="l2-title">
        <div className="l2-film-frame relative isolate grid h-full place-items-center [background:var(--orne-surface-64)] md:pt-17">
          <HeroVideo motion={motion} />
          <div className="l2-film-card relative w-[min(820px,100%)]">
            <h1 id="l2-title">지금 들어갈까?</h1>
            {practice && arena ? <p>궁금한 종목을 살펴보고, 모의매매로 사고팔고<br/>친구·<strong className="font-semibold text-white">AI 봇</strong>과 수익률도 겨뤄보세요</p>
              : <p>궁금한 종목과 시장을 움직이는 숫자를<br/>한곳에서 살펴보세요{!practice && !arena ? <><br/>모의매매와 Arena는 준비 중이에요</> : !practice ? <><br/>모의매매는 준비 중이에요</> : <><br/>Arena는 준비 중이에요</>}</p>}
          </div>
          <a className="l2-film-next absolute grid h-12 w-12 place-items-center [backdrop-filter:blur(12px)]" href={practice ? '#l2-practice' : arena ? '#l2-arena' : '#l2-market'} aria-label={practice ? '모의매매 사용 과정 살펴보기' : '오르네 기능 살펴보기'}><Icon name="chevron-down" /></a>
        </div>
      </section>

      {practice && <section id="l2-practice" className="l2-section l2-feature l2-practice" aria-labelledby="l2-practice-title" data-scene>
        <div className="l2-wrap l2-split grid items-center">
          <div className="l2-copy"><p className="l2-label">모의매매</p><h2 id="l2-practice-title"><span className="l2-desktop-copy">장이 끝나도<br/>내 타이밍은<br/>끝나지 않으니까</span><span className="l2-mobile-copy">장이 끝나도<br/>내 타이밍대로</span></h2><p className="l2-body"><span className="l2-desktop-copy">선물자산 기반 추정가격으로<br/>장 마감 후에도 모의매매를 이어가세요.</span><span className="l2-mobile-copy">장 마감 후에도 추정가격으로<br/>사고팔며 내 판단을 확인하세요.</span></p><p className="l2-detail">대회에 참가하지 않아도 괜찮아요.<br/>사고 싶었던 종목, 팔고 싶었던 순간.<br/>모의매매로 먼저 시도해 보세요.</p><p className="l2-disclosure">지원 종목에 한해 제공되며, 추정가격은 실제 주가와 다를 수 있어요.</p></div>
          <div className="l2-product-scene min-w-0" data-media-slot="practice"><FeaturePhone feature="practice" motion={motion} /></div>
        </div>
      </section>}

      {arena && <section id="l2-arena" className="l2-section l2-feature l2-feature-reverse l2-arena" aria-labelledby="l2-arena-title" data-scene>
        <div className="l2-wrap l2-split grid items-center">
          <div className="l2-copy"><p className="l2-label">오르네 Arena</p><h2 id="l2-arena-title"><span className="l2-desktop-copy">친구도, AI 봇도<br/>이번 달엔<br/>나의 경쟁자</span><span className="l2-mobile-copy">친구도, AI 봇도<br/>이번 달의 경쟁자</span></h2><p className="l2-body"><span className="l2-desktop-copy">누구의 생각이 맞았을까?<br/>같은 시장, 서로 다른 판단.<br/>이번 달 리더보드에서 확인해 보세요.</span><span className="l2-mobile-copy">매월 가상자금 1억원으로 시작해<br/>친구와 AI 봇의 수익률에 도전하세요.</span></p><div className="l2-arena-rule"><b>매월, 가상자금 1억원으로</b><span>새로운 대회가 시작되면 다시 같은 출발선으로.</span></div><Link to={arenaPath} className="l2-inline-link gap-1.75">Arena 둘러보기 <Icon name="chevron-right"/></Link></div>
          <div className="l2-product-scene min-w-0" data-media-slot="arena"><FeaturePhone feature="arena" motion={motion} /></div>
        </div>
      </section>}

      <section id="l2-market" className="l2-section l2-feature l2-market" aria-labelledby="l2-market-title" data-scene>
        <div className="l2-wrap l2-split grid items-center">
          <div className="l2-copy"><p className="l2-label">마켓</p><h2 id="l2-market-title"><span className="l2-desktop-copy">주가 옆에,<br/>시장을 움직이는<br/>숫자들</span><span className="l2-mobile-copy">유가부터 금리까지<br/>한눈에</span></h2><p className="l2-body"><span className="l2-desktop-copy">유가와 환율, 금리부터 경제 일정까지.<br/>궁금했던 시장을 한곳에서 살펴보세요.</span><span className="l2-mobile-copy">주가와 시장 지표, 경제 일정까지.<br/>필요한 정보를 한곳에서 확인하세요.</span></p><Link to="/" className="l2-inline-link gap-1.75">마켓 둘러보기 <Icon name="chevron-right"/></Link></div>
          <div className="l2-product-scene min-w-0" data-media-slot="market"><FeaturePhone feature="market" motion={motion} /></div>
        </div>
      </section>

      <AboutFaq practice={practice} arena={arena} />

      <section className="l2-finish relative isolate overflow-hidden text-center text-[white] [background:var(--orne-surface-64)]" aria-labelledby="l2-finish-title" data-scene>
        <div className="l2-finish-copy relative z-10">
          <h2 id="l2-finish-title">궁금했던 종목부터<br/>오르네에서 시작해 보세요</h2>
          <EntryButtons />
        </div>
      </section>
    </main>
    <SiteFooter />
    <PageScrollbar label="소개 페이지 스크롤" controls="l2-main" className="top-1 right-0 bottom-1 z-40" />
  </div>
}
