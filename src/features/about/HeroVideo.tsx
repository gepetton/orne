import { useEffect, useRef } from 'react'

export function HeroVideo({ motion }: { motion: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let inView = false
    const syncPlayback = () => {
      if (motion && inView && !document.hidden) {
        // Autoplay restrictions leave the poster visible; the motion control retries.
        void video.play().catch(() => {
          if (video.error) video.style.visibility = 'hidden'
        })
      } else {
        video.pause()
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return
      inView = entry.isIntersecting
      syncPlayback()
    })
    observer.observe(video)
    document.addEventListener('visibilitychange', syncPlayback)
    syncPlayback()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncPlayback)
      video.pause()
    }
  }, [motion])

  return <div className="l2-film-background absolute -inset-3 z-[-2] filter-[blur(6px)_saturate(.85)]" data-media-slot="hero-background" aria-hidden="true">
    <video
      ref={videoRef}
      className="l2-film-video w-full object-cover object-center"
      src="/assets/landing/hero/hero-final.webm"
      poster="/assets/landing/hero/hero-poster.webp"
      muted
      loop
      playsInline
      preload="metadata"
      tabIndex={-1}
      onError={event => { event.currentTarget.style.visibility = 'hidden' }}
    />
  </div>
}
