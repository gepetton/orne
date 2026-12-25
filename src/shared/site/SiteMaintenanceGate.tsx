import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { maintenanceAccessPath } from '../../lib/site/maintenance-policy'
import { allFeaturesOpen, parseSiteFeatures, type SiteFeatures } from '../../lib/site/site-features'
import { SiteFeaturesContext } from '../../lib/site/use-site-features'

const enabled = import.meta.env.PROD || import.meta.env.VITE_MAINTENANCE_CHECK === 'true'
export function SiteMaintenanceGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const bypass = maintenanceAccessPath(pathname)
  const [state, setState] = useState<{ path: string; maintenance: boolean; features: SiteFeatures; chat: boolean } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let stopped = false, busy = false
    const controller = new AbortController()
    async function check() {
      if (busy || document.hidden || stopped) return
      busy = true
      let maintenance = true, features = allFeaturesOpen, chat = false
      try {
        const response = await fetch('/site-status.json', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]) })
        if (response.ok) {
          const status = await response.json()
          maintenance = status.maintenance !== false
          features = parseSiteFeatures(status.features)
          chat = status.chat === true
        }
      } catch { /* Keep the website closed when availability cannot be verified. */ }
      if (!stopped) setState({ path: pathname, maintenance, features, chat })
      busy = false
    }
    void check()
    const timer = window.setInterval(() => { void check() }, 30000)
    const resume = () => { void check() }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => { stopped = true; controller.abort(); clearInterval(timer); window.removeEventListener('focus', resume); document.removeEventListener('visibilitychange', resume) }
  }, [pathname])
  if (!enabled) return children
  // Bypass paths (login, admin, policies) render without waiting, and learn the areas when the read
  // lands. An unreadable status there leaves every area open: the API still refuses closed ones.
  if (bypass) return <SiteFeaturesContext value={{ features: state?.features ?? allFeaturesOpen, ready: state !== null }}>{children}</SiteFeaturesContext>
  // A first visit, or a move from a closed or unverified state, waits for this path's own read. A move
  // after an open read keeps the mounted app and rechecks in the background, so a change still closes it.
  if (!state || (state.path !== pathname && state.maintenance)) return <main className="min-h-screen bg-white" aria-label="서비스 상태 확인" aria-busy="true" />
  if (!state.maintenance) return <SiteFeaturesContext value={{ features: state.features, ready: true, chat: state.chat }}>{children}</SiteFeaturesContext>
  return <main className="grid min-h-screen place-items-center bg-white p-6 text-center text-[color:var(--orne-brand-navy)]"><section className="w-full max-w-[440px] rounded-3xl border border-[color:var(--orne-border-02)] px-6 py-12 shadow-[0_12px_48px_rgb(11_31_59_/_5%)]"><p className="mb-5 text-sm font-semibold text-[color:var(--orne-border-25)]">오르네</p><h1 className="mb-[18px] text-[26px] font-bold tracking-[-.04em]">서비스 점검 중입니다</h1><p className="text-[15px] leading-[1.85] text-[color:var(--orne-border-25)]">잠시 서비스를 정비하고 있어요.<br />점검이 끝나면 다시 이용하실 수 있습니다.</p></section></main>
}
