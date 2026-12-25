import { MemberProfileProvider } from './lib/account/MemberProfileProvider'
import './App.css'
import './shared/site/app-header.css'
import { ErrorBoundary } from './shared/ui/ErrorBoundary'
import { loadChunk } from './lib/lazy-with-reload'
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from 'react-router-dom'
import {
  MacroSnapshot,
} from './features/market/MarketPanels'
import { EmptyState, Icon } from './shared/ui/ui'
import { HomeOverview, MarketCategoryPage } from './features/market/HomeOverview'
import { AssetDetail } from './features/market/AssetDetail'
import { useAuth } from './lib/auth/use-auth'
import { logout, safeLoginReturn, savedLoginReturn, startLogin, dropSuspendedLogin, withdrawalNotices } from './lib/auth/session'
import { SignupPage } from './features/auth/SignupPage'
import { LoginPage } from './features/auth/LoginPage'
import { HeaderProfileMenu } from './features/account/HeaderProfileMenu'
import { domesticMarketInstrument } from './lib/market/domestic-stock-quotes'
import { ThemeSwitch } from './shared/site/ThemeSwitch'
import { SiteFooter } from './shared/site/SiteFooter'
import { PolicyPage } from './features/policy/PolicyPage'
import { priceSourcesTitle } from './lib/policy-content'
import { CalendarPage, CalendarEventPage } from './features/calendar/CalendarPage'
import { FeatureLoginGate } from './shared/ui/FeatureLoginGate'
import { MyPage } from './features/account/MyPage'
import { MemberOverview } from './features/account/MemberOverview'
import { RejoinPage } from './features/auth/RejoinPage'
import { WithdrawalDialog } from './features/account/WithdrawalDialog'
import { AccountPage } from './features/account/AccountPage'
import { TradeChat } from './features/chat/TradeChat'
import { FriendsPage } from './features/friends/FriendsPage'
import { FriendRequestBadge } from './features/friends/FriendRequestBadge'
import { FriendsProvider } from './features/friends/FriendsProvider'
import { marketAsset, marketPageAssets } from './lib/detail-assets'
import { bitgetEquity } from './lib/market/bitget-equities'
import { useServedEquities } from './lib/market/served-equities'
import { isSummaryOnlyMarket } from './lib/market/api'
import { usePreferences } from './lib/preferences-context'
import { featureForPath, type SiteFeature, type SiteFeatures } from './lib/site/site-features'
import { useSiteAreas } from './lib/site/use-site-features'
import { FeatureClosed } from './shared/site/FeatureClosed'

const PersonalTradingPage = lazy(() => loadChunk('personal-trading', () => import('./features/personal/PersonalTradingPage')).then(module => ({ default: module.PersonalTradingPage })))
const CompetitionsPage = lazy(() => loadChunk('competitions', () => import('./features/arena/CompetitionsPage')).then(module => ({ default: module.CompetitionsPage })))
const ArenaTradingPage = lazy(() => loadChunk('arena-trading', () => import('./features/arena/ArenaTradingPage')).then(module => ({ default: module.ArenaTradingPage })))
const AdminApp = lazy(() => loadChunk('admin', () => import('./features/admin/AdminApp')))
const AboutPage = lazy(() => loadChunk('about', () => import('./features/about/AboutPage')))

const pageTitles: Record<string, string> = {
  '/about': '오르네 소개',
  '/': '마켓', '/markets': '마켓', '/calendar': '경제 캘린더',
  '/practice': '모의매매', '/competitions': 'Arena', '/competitions/trade': 'Arena 거래',
  '/me': '내 활동', '/me/overview': '내 정보', '/me/account': '계정 관리', '/friends': '친구', '/login': '로그인', '/auth/callback': '로그인', '/signup': '회원가입',
  '/macro': '경제지표', '/settings': '설정',
  '/privacy': '개인정보 처리방침', '/privacy-collection': '개인정보 수집·이용 안내', '/terms': '이용약관', '/disclaimer': '면책 안내',
  '/data-sources': priceSourcesTitle,
  '/admin': '관리자', '/admin/members': '관리자 - 회원',
  '/admin/catalog': '관리자 - 종목·지표', '/admin/sources': '관리자 - 데이터 원천',
  '/admin/competitions': '관리자 - 월간 대회', '/admin/bots': '관리자 - 봇',
  '/admin/activity': '관리자 - 변경 이력', '/admin/usage': '관리자 - 호출량·한도',
}

const scrollPositions = new Map<string, number>()
try {
  const saved = JSON.parse(sessionStorage.getItem('orne:scroll') ?? '{}')
  for (const [key, value] of Object.entries(saved)) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) scrollPositions.set(key, value)
  }
} catch { /* Scroll restoration remains available in memory when storage is unavailable. */ }
function ScrollMemory() {
  const location = useLocation(),
    action = useNavigationType()
  const positionKey = `${location.pathname}${location.search}:${location.key}`
  const preserveScroll = location.state?.preserveScroll === true
  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    const persist = () => {
      try { sessionStorage.setItem('orne:scroll', JSON.stringify(Object.fromEntries(scrollPositions))) } catch { /* Optional session state. */ }
    }
    window.addEventListener('pagehide', persist)
    return () => {
      window.removeEventListener('pagehide', persist)
      history.scrollRestoration = previous
    }
  }, [])
  useLayoutEffect(() => {
    const position =
      action === 'POP' ? scrollPositions.get(positionKey) || 0 : preserveScroll ? window.scrollY : 0
    window.scrollTo(0, position)
    const remember = () => scrollPositions.set(positionKey, window.scrollY)
    remember()
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [positionKey, action, preserveScroll])
  return null
}
function Header({ signedIn, onSignOut, features, authPending = false, loginGate = false }: { signedIn: boolean; onSignOut: () => void; features: SiteFeatures; authPending?: boolean; loginGate?: boolean }) {
  const location = useLocation()
  // The bottom tab bar is navigation between areas; with fewer than two open it only takes space.
  const mobileTabs = [features.market, features.practice, features.arena, features.account].filter(Boolean).length
  const accountTabActive = /^\/(?:me(?:\/(?:overview|account))?|friends)\/?$/.test(location.pathname)
  const [scrolled, setScrolled] = useState(() => window.scrollY > 8)
  useLayoutEffect(() => {
    const update = () => setScrolled(window.scrollY > 8)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [location.key])
  return <>
    <div className="mobile-status-surface" aria-hidden="true" />
    <header
      data-login-gate={loginGate}
      data-mobile-tabs={mobileTabs < 2 ? 'hidden' : undefined}
      data-hide-mobile-header={/^\/(?:markets\/[^/]+|practice|competitions(?:\/trade)?)\/?$/.test(location.pathname)}
      data-scrolled={scrolled}
      className="app-header inset-x-0 top-0 z-30 flex items-center py-0 md:dark:bg-(--header-ink) md:dark:text-foreground md:dark:after:hidden md:dark:[&>*>a:focus-visible]:outline-(--orne-paper)"
    >
      <Link to="/" className="brand" aria-label="ORNE">
        <span className="app-brand-lockup"><img src="/assets/brand/on-family/orne_symbol_color_128.webp" alt="" width="28" height="28" /><span>오르네</span></span>
      </Link>
      <nav className="app-primary-nav items-stretch" aria-label="서비스 메뉴">
        {features.market && <Link to="/" className={location.pathname === '/' || location.pathname.startsWith('/markets') ? 'active' : undefined} aria-current={location.pathname === '/' || location.pathname.startsWith('/markets') ? 'page' : undefined}><Icon name="chart-no-axes-combined" className="mobile-tab-icon" />마켓</Link>}
        {features.practice && <NavLink to="/practice"><Icon name="coins" className="mobile-tab-icon" />모의매매</NavLink>}
        {features.arena && <NavLink to="/competitions" className="arena-nav md:dark:text-(--orne-text-11)" aria-label="오르네 Arena"><span className="relative"><img className="arena-nav-crown pointer-events-none absolute [transform:rotate(-12deg)]" src="/assets/icons/crown.svg" alt="" width="13" height="13" /><span className="arena-nav-word">Arena</span></span></NavLink>}
        {features.account && <Link to="/me/overview" className="mobile-account-tab" aria-current={accountTabActive ? 'page' : undefined}>
          <span className="relative">
            <Icon name="user-round" className="mobile-tab-icon" />
            {signedIn && <FriendRequestBadge className="absolute -top-1 left-[calc(100%-4px)]" />}
          </span>
          내 정보
        </Link>}
      </nav>
      <div className="header-controls items-center">
        <Link className="header-about" to="/about">서비스 소개</Link>
        <ThemeSwitch />
        {!features.account ? null : authPending ? <span aria-hidden="true" className="h-[34px] w-[34px] rounded-full bg-line/60 md:dark:bg-(--orne-dark-line)" /> : signedIn ? <HeaderProfileMenu key={location.key} onSignOut={onSignOut} /> : <Link className="header-login min-h-11 md:dark:bg-(--orne-paper) md:dark:text-(--orne-dark-card) md:dark:hover:bg-(--orne-surface-12)" to="/login" state={{ returnTo: location.pathname + location.search + location.hash }}>로그인</Link>}
      </div>
    </header>
  </>
}
function MarketsPage() {
  const { id } = useParams()
  const bitget = bitgetEquity(id)
  const served = useServedEquities(bitget !== undefined)
  if (!id) return <HomeOverview />
  if (isSummaryOnlyMarket(id)) return <Navigate to="/" replace />
  if (bitget && !served.known) return null
  const chosen = bitget && !served.equities.includes(bitget) ? undefined : marketAsset(id)
  if (!chosen) return <NotFound />
  return <AssetDetail key={chosen.id} asset={chosen} />
}
function MacroPage() {
  return (
    <div className="standard-page">
      <MacroSnapshot full />
    </div>
  )
}
function SettingsPage() {
  const {
    t,
    theme,
    setTheme,
  } = usePreferences()
  return (
    <div className="settings-page m-0 max-w-210 max-lg:max-w-190">
      <section className="ob-card">
        <h2>{t('appearance')}</h2>
        <div className="theme-options grid grid-cols-[1fr_1fr] gap-4 max-md:gap-2.5">
          {(['light', 'dark'] as const).map((value) => (
            <button
              key={value}
              className={`theme-option text-left ${value === theme ? 'selected' : ''}`}
              aria-pressed={value === theme}
              onClick={() => setTheme(value)}
            >
              <span className={`theme-thumbnail ${value}`} aria-hidden="true">
                <i />
                <span>
                  <i />
                  <i />
                  <i />
                </span>
              </span>
              <span className="theme-option-label mx-1 mt-3 mb-1 flex items-center gap-2">
                <Icon name={value === 'light' ? 'sun' : 'moon'} />
                <strong>{t(value)}</strong>
                {value === theme && <Icon name="check" />}
              </span>
              <small>
                {t(value === 'light' ? 'lightDescription' : 'darkDescription')}
              </small>
            </button>
          ))}
        </div>
      </section>
      <section className="ob-card">
        <h2>{t('preferences')}</h2>
        <div className="setting-row flex items-center justify-between gap-6 border-t border-t-line px-0 py-4 max-md:gap-3 max-md:text-[13px]">
          <span>{t('timezone')}</span>
          <span id="settings-timezone" className="text-muted">한국 표준시 (KST)</span>
        </div>
        <p className="text-[12px] leading-[1.8] text-muted">{t('localPreferences')}</p>
      </section>
    </div>
  )
}
function NotFound() {
  const { t } = usePreferences()
  return (
    <div className="standard-page">
      <EmptyState
        icon="search"
        title={t('notFound')}
        description={t('notFoundHelp')}
      >
        <Link to="/" className="ob-button primary">
          {t('backToMarkets')}
        </Link>
      </EmptyState>
    </div>
  )
}
export default function App() {
  const { t } = usePreferences()
  const { pathname, search, hash, state: navigationState } = useLocation()
  const navigate = useNavigate()
  const bitget = bitgetEquity(/^\/markets\/([^/]+)\/?$/.exec(pathname)?.[1])
  const servedEquities = useServedEquities(bitget !== undefined).equities
  useEffect(() => {
    const path = pathname.replace(/\/$/, '') || '/'
    const asset = [...marketPageAssets, ...servedEquities].find(item => `/markets/${item.id}` === path)
    const title = (path.startsWith('/calendar/') ? '경제 일정' : undefined) ?? asset?.name.ko ?? pageTitles[path] ?? (path.startsWith('/markets/category/') ? '마켓' : '')
    document.title = path === '/about' ? '오르네 소개' : title ? `${title} | 오르네` : '오르네'
  }, [pathname, servedEquities])
  const auth = useAuth()
  const { features, ready: areasReady } = useSiteAreas()
  const signedIn = auth.user !== null
  const loginReturn = safeLoginReturn(navigationState?.returnTo)
  const signOut = async () => { await logout(); navigate('/', { replace: true }) }
  // While login is closed, the sign-in pages stay reachable only on the administrator's way in
  // (/admin sends visitors to /login with an /admin return); the API admits allowlisted operators only.
  const signInPage = pathname === '/login' || pathname === '/auth/callback'
  // The kept login serves the withdrawal request on the sign-in page and nothing else.
  useEffect(() => { if (auth.suspended && !signInPage) void dropSuspendedLogin() }, [auth.suspended, signInPage])
  const loginDestination = pathname === '/auth/callback' ? savedLoginReturn() : loginReturn
  const area: SiteFeature | null = featureForPath(pathname) ?? (signInPage && !loginDestination.startsWith('/admin') ? 'account' : null)
  const closedArea = area && !features[area] ? area : null
  if (!closedArea && auth.loading && ['/login', '/signup', '/auth/callback', '/me', '/me/overview', '/me/account', '/friends'].includes(pathname)) {
    if (['/login', '/signup', '/auth/callback'].includes(pathname)) return <ErrorBoundary key={pathname} homeLink><LoginPage busy onSignIn={() => {}} /></ErrorBoundary>
    return <>
      <Header signedIn={false} authPending features={features} onSignOut={() => {}} />
      <main className="mx-auto min-h-[70vh] max-w-[1200px] px-7 pt-[calc(var(--ob-header)_+_40px)] pb-16" aria-busy="true" aria-label="페이지 불러오는 중">
        <div aria-hidden="true" className="space-y-8">
          <div className="h-8 w-32 rounded bg-line/60" />
          <div className="h-40 rounded-xl bg-line/30" />
          <div className="h-5 w-48 rounded bg-line/50" />
          {[0, 1, 2].map(row => <div key={row} className="flex items-center gap-6 py-3"><div className="h-10 w-10 rounded-full bg-line/40"/><div className="h-4 w-48 rounded bg-line/40"/><div className="ml-auto h-4 w-24 rounded bg-line/40"/></div>)}
        </div>
      </main>
      <SiteFooter />
    </>
  }
  const isHome = pathname === '/markets' || pathname === '/'
  const marketDetailId = /^\/markets\/([^/]+)\/?$/.exec(pathname)?.[1]
  const showDomesticFxCredit = /^\/(?:practice|competitions\/trade)\/?$/.test(pathname) || Boolean(marketDetailId && domesticMarketInstrument(marketDetailId)) || /^\/markets\/category\/(?:domestic|stocks)\/?$/.test(pathname)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return <><ScrollMemory /><ErrorBoundary key={pathname} homeLink><Suspense fallback={null}><AdminApp /></Suspense></ErrorBoundary></>
  if (import.meta.env.DEV && pathname === '/preview/withdrawal') return <WithdrawalDialog preview suspended={new URLSearchParams(search).has('suspended')} onClose={() => navigate('/')} />
  if (pathname === '/signup' && !closedArea) {
    const preview = import.meta.env.DEV && new URLSearchParams(search).get('preview') === '1'
    if (!preview && signedIn) return <Navigate to={savedLoginReturn()} replace />
    if (!preview && !auth.needsSignup) return <Navigate to="/login" replace />
    return <><ScrollMemory /><ErrorBoundary key={pathname} homeLink><SignupPage preview={preview} busy={auth.busy} error={auth.error} onCancel={signOut} /></ErrorBoundary></>
  }
  if (signInPage && !closedArea) {
    if (!areasReady) return <ErrorBoundary key={pathname} homeLink><LoginPage busy onSignIn={() => {}} /></ErrorBoundary>
    if (auth.needsRejoin) return <ErrorBoundary key={pathname} homeLink><RejoinPage busy={auth.busy} error={auth.error} onCancel={signOut} /></ErrorBoundary>
    if (auth.needsSignup) return <Navigate to="/signup" replace />
    const destination = loginDestination
    return signedIn ? <Navigate to={destination} replace /> : <><ScrollMemory /><ErrorBoundary key={pathname} homeLink><LoginPage onSignIn={provider => { void startLogin(provider, destination) }} busy={auth.busy} error={auth.error} onLeaveSuspended={auth.suspended ? () => { void dropSuspendedLogin() } : undefined} notice={Object.values(withdrawalNotices).find(notice => notice === navigationState?.notice)} /></ErrorBoundary></>
  }
  if (['/landing', '/landing/', '/landing2', '/landing2/'].includes(pathname)) {
    return <Navigate to={`/about${search}${hash}`} replace />
  }
  if (pathname === '/about' || pathname === '/about/') {
    return <><ScrollMemory /><ErrorBoundary key={pathname} homeLink><Suspense fallback={<main className="min-h-screen bg-white" aria-label="서비스 소개" aria-busy="true" />}><AboutPage /></Suspense></ErrorBoundary></>
  }
  const standalonePolicy = ['privacy', 'privacy-collection', 'terms', 'disclaimer', 'data-sources']
    .find(page => pathname.replace(/\/$/, '') === `/${page}`)
  if (standalonePolicy) {
    return <><ScrollMemory /><main id="main-content" className="main-content min-h-screen px-7 py-6"><ErrorBoundary key={pathname} homeLink><PolicyPage page={standalonePolicy} /></ErrorBoundary></main></>
  }
  const loginGateVisible = !closedArea && (!signedIn || auth.loading) && /^\/(competitions\/trade|calendar(?:\/[^/]+)?)\/?$/.test(pathname)
  const chatBeside = !closedArea && !loginGateVisible && /^\/(practice|competitions(?:\/trade)?)\/?$/.test(pathname)
  return (
    <MemberProfileProvider key={auth.user?.member.id || 'signed-out'} memberId={auth.user?.member.id || null}>
    <FriendsProvider key={auth.user?.member.id || 'signed-out'} memberId={auth.user?.member.id || null}>
      <ScrollMemory />
      <a className="skip-link fixed z-100 bg-accent text-accent-foreground" href="#main-content" inert={loginGateVisible} aria-hidden={loginGateVisible || undefined}>
        {t('skipContent')}
      </a>
      <Header signedIn={signedIn} authPending={auth.loading} features={features} loginGate={loginGateVisible} onSignOut={() => { void signOut() }} />
      <main
        className={`main-content ${isHome ? 'pt-[var(--ob-header)]' : 'pt-[calc(var(--ob-header)_+_24px)] max-lg:pt-[calc(var(--ob-header)_+_6px)]'} px-7 max-lg:px-5 [@media(max-width:767px)]:px-(--mobile-page-gutter)`}
        id="main-content"
      >
        {auth.error && features.account && <p role="alert" className="mb-4 text-sm">{auth.error}</p>}
        <ErrorBoundary key={pathname}>
        <Suspense fallback={null}>
          {closedArea ? <FeatureClosed feature={closedArea} /> : <Routes>
            <Route path="/" element={<MarketsPage />} />
            <Route
              path="/markets"
              element={<Navigate to={{ pathname: '/', search, hash }} replace />}
            />
            <Route
              path="/markets/:id"
              element={<MarketsPage />}
            />
            <Route path="/markets/category/:section" element={<MarketCategoryPage />} />
            <Route path="/practice" element={<PersonalTradingPage />} />
            <Route path="/competitions" element={auth.loading ? null : <CompetitionsPage key={signedIn ? 'member' : 'guest'} signedIn={signedIn} />} />
            <Route path="/competitions/trade" element={<FeatureLoginGate feature="arena" signedIn={signedIn} pending={auth.loading} background={<CompetitionsPage signedIn={false} backgroundOnly />}><ArenaTradingPage signedIn={signedIn} /></FeatureLoginGate>} />
            <Route path="/me/account" element={<AccountPage login={auth.user ? { provider: auth.user.provider, signedInAt: auth.user.member.lastLoginAt } : null} signedIn={signedIn} onSignOut={() => { void signOut() }} />} />
            <Route path="/me/overview" element={<MemberOverview signedIn={signedIn} />} />
            <Route path="/me" element={<MyPage signedIn={signedIn} />} />
            <Route path="/friends" element={<FriendsPage signedIn={signedIn} />} />
            <Route path="/saved" element={<Navigate to="/" replace />} />
            <Route path="/macro" element={<MacroPage />} />
            <Route path="/calendar" element={<FeatureLoginGate feature="calendar" signedIn={signedIn} pending={auth.loading}><CalendarPage /></FeatureLoginGate>} />
            <Route path="/calendar/:eventId" element={<FeatureLoginGate feature="calendar" signedIn={signedIn} pending={auth.loading}><CalendarEventPage /></FeatureLoginGate>} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/contact" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>}
        </Suspense>
        </ErrorBoundary>
        {chatBeside && <TradeChat ticket={!/^\/competitions\/?$/.test(pathname)} />}
      </main>
      <SiteFooter inert={loginGateVisible} homeFx={pathname === '/' && !closedArea} domesticFx={showDomesticFxCredit && !closedArea}>
        <Link className="mobile-about-link" to="/about">서비스 소개</Link>
      </SiteFooter>
    </FriendsProvider>
    </MemberProfileProvider>
  )
}
