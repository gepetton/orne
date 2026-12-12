import { useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { MarketShareBanner } from '../../shared/promotions/MarketShareBanner'
import { ArenaPromo } from '../../shared/promotions/ArenaPromo'
import { OrneIcon } from '../../shared/icons/OrneIcon'
import { useSiteFeatures } from '../../lib/site/use-site-features'
import '../../shared/promotions/market-promotions.css'

const reducedMotion = '(prefers-reduced-motion: reduce)'
const desktopWidth = '(min-width: 768px)'

export function MarketPromotions() {
  // A closed Arena leaves the share banner alone, without carousel controls for a single slide.
  return useSiteFeatures().arena ? <PromotionCarousel /> : <div className="market-promotions"><div className="market-promo-viewport relative overflow-hidden"><div className="market-promo-track"><MarketShareBanner /></div></div></div>
}

function PromotionCarousel() {
  const [viewportRef, carousel] = useEmblaCarousel({
    loop: true, align: 'start', breakpoints: { [reducedMotion]: { duration: 0 } },
  })
  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia(reducedMotion).matches)
  const [desktop, setDesktop] = useState(() => window.matchMedia(desktopWidth).matches)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const width = window.matchMedia(desktopWidth)
    const update = () => setDesktop(width.matches)
    width.addEventListener('change', update)
    return () => width.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!carousel) return
    const sync = () => setSlide(carousel.selectedScrollSnap())
    sync()
    carousel.on('select', sync).on('reInit', sync)
    return () => { carousel.off('select', sync).off('reInit', sync) }
  }, [carousel])

  useEffect(() => {
    const motion = window.matchMedia(reducedMotion)
    const respectMotion = () => { if (motion.matches) setPaused(true) }
    motion.addEventListener('change', respectMotion)
    return () => motion.removeEventListener('change', respectMotion)
  }, [])

  useEffect(() => {
    if (paused || (desktop && hovered)) return
    if (!carousel) return
    const el = carousel.rootNode()
    const timer = window.setInterval(() => {
      if (document.hidden) return
      const rect = el.getBoundingClientRect()
      if (rect.bottom > 0 && rect.top < window.innerHeight) carousel.scrollNext()
    }, desktop ? 5000 : 6000)
    return () => window.clearInterval(timer)
  }, [carousel, paused, desktop, hovered])

  // Embla measures offsetLeft. Its translated track becomes the slides' offset parent, so the
  // viewport must be one too, or a re-measure shifts slides by the page gutter.
  return <div className="market-promotions" data-slide={slide}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
    onPointerLeave={() => setHovered(false)}>
    <div className="market-promo-viewport relative overflow-hidden" ref={viewportRef} onPointerDown={() => setPaused(true)} onFocusCapture={() => setPaused(true)}>
      <div className="market-promo-track [touch-action:pan-y_pinch-zoom]">
        <ArenaPromo />
        <MarketShareBanner />
      </div>
    </div>
    {[-1, 1].map(step => <button type="button" key={step}
      className={`market-promo-arrow ${step < 0 ? 'is-prev' : 'is-next'}`}
      aria-label={step < 0 ? '이전 배너' : '다음 배너'}
      onClick={() => {
        setPaused(true)
        if (step < 0) carousel?.scrollPrev()
        else carousel?.scrollNext()
      }}>
      <OrneIcon name="chevron-right" size={22} />
    </button>)}
    <div className="market-promo-controls" role="group" aria-label="마켓 배너">
      {['Arena 배너', '하이닉스 공유 배너'].map((label, i) => <button type="button" key={label} aria-label={label}
        aria-current={slide === i ? 'true' : undefined} onClick={() => { setPaused(true); if (carousel && i !== carousel.selectedScrollSnap()) carousel.scrollNext() }}><i /></button>)}
      <button type="button" className="market-promo-playback" aria-label={paused ? '배너 자동 재생' : '배너 일시 정지'} onClick={() => setPaused(!paused)}>
        <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
      </button>
    </div>
  </div>
}
