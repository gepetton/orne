import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Icon } from '../../shared/ui/ui'
import { useAuth } from '../../lib/auth/use-auth'
import { useAdminRead } from '../../lib/admin/api'
import { AdminCommandProvider } from './AdminCommands'
import { AdminRegistry } from './AdminRegistry'
import { AdminLiveOverview, AdminLiveActivity, AdminIngestionJobs } from './AdminOperations'
import { AdminLiveUsage } from './AdminLiveUsage'
import { AdminLiveCompetitions } from './AdminLiveCompetitions'
import { AdminPersonalProducts } from './AdminPersonalProducts'
import { AdminLiveChat } from './AdminLiveChat'
import { chatAbsent } from '../../lib/admin/chat'
import { ReadState } from './AdminLiveUI'
import '../../shared/ui/feature-layout.css'
import './admin.css'
const navigation = [
  { to: '/admin', label: '운영 현황', icon: 'gauge' },
  { to: '/admin/members', label: '회원', icon: 'users' },
  { to: '/admin/catalog', label: '종목 및 지표', icon: 'chart-no-axes-combined' },
  { to: '/admin/sources', label: '데이터 원천', icon: 'globe' },
  { to: '/admin/usage', label: '호출량과 한도', icon: 'chart-no-axes-column-increasing' },
  { to: '/admin/competitions', label: '월간 대회', icon: 'calendar-days' },
  { to: '/admin/bots', label: '봇', icon: 'settings' },
  { to: '/admin/chat', label: '채팅', icon: 'user-round' },
  { to: '/admin/activity', label: '변경 이력', icon: 'clock-3' },
]
function AdminShell({ memberId }: { memberId: string }) {
  // The chat menu waits for an API that has it.
  const chat = useAdminRead('/chat')
  const menu = navigation.filter(n => n.to !== '/admin/chat' || (!chat.loading && !chatAbsent(chat.error)))
  return <div className="admin-shell min-h-screen text-(--ad-text) [background:var(--ad-canvas)]"><AdminCommandProvider memberId={memberId}>
    <a href="#admin-main" className="admin-skip fixed z-[80]">본문으로 이동</a>
    <aside className="admin-sidebar [background:var(--ad-canvas)]">
      <Link to="/admin" className="admin-brand shrink-0" aria-label="오르네 운영 현황">
        <img src="/assets/brand/on-family/orne_symbol_color_1024.png" width="26" height="26" alt="" />
        <strong>오르네 관리</strong>
      </Link>
      <nav aria-label="관리자 메뉴">
        {menu.map(n => <NavLink key={n.to} to={n.to} end={n.to === '/admin'}>
          <Icon name={n.icon} /><span>{n.label}</span>
        </NavLink>)}
      </nav>
      <div className="admin-sidebar-bottom">
        <Link to="/"><Icon name="arrow-up-right" />사이트 보기</Link>
        <div className="admin-operator justify-between"><strong>관리자</strong><span title={memberId}>{memberId.slice(0, 8)}</span></div>
      </div>
    </aside>
    <div className="admin-body min-h-screen min-w-0 [background:var(--ad-surface)]"><main id="admin-main" className="admin-main" tabIndex={-1}>
      <Routes>
        <Route path="/admin" element={<AdminLiveOverview />} />
        <Route path="/admin/members" element={<AdminRegistry key="member" entities={['member']} title="회원" />} />
        <Route path="/admin/catalog" element={<><AdminRegistry key="asset" entities={['asset', 'instrument', 'market', 'macro']} title="종목 및 지표" /><AdminPersonalProducts /></>} />
        <Route path="/admin/sources" element={<><AdminRegistry key="policy" entities={['policy', 'usage-budget']} title="데이터 원천" /><AdminIngestionJobs /></>} />
        <Route path="/admin/usage" element={<AdminLiveUsage />} />
        <Route path="/admin/competitions" element={<AdminLiveCompetitions />} />
        <Route path="/admin/bots" element={<AdminRegistry key="bot" entities={['bot']} title="봇" description="등록 상태를 활성으로 바꿔도 전략 실행과 대회 참가에는 별도 조치가 필요합니다." />} />
        <Route path="/admin/chat" element={<AdminLiveChat />} />
        <Route path="/admin/activity" element={<AdminLiveActivity />} />
        <Route path="*" element={<div className="admin-empty flex-col justify-center text-(--ad-muted)"><h1>관리 페이지를 찾을 수 없습니다</h1><Link to="/admin" className="admin-button justify-center whitespace-nowrap">운영 현황으로</Link></div>} />
      </Routes>
    </main></div>
  </AdminCommandProvider></div>
}
function AuthorizedAdmin({ memberId }: { memberId: string }) {
  const session = useAdminRead<{ memberId: string; role: string }>('/session')
  if (session.data?.memberId === memberId && session.data.role === 'operator') return <AdminShell key={memberId} memberId={memberId} />
  return <div className="admin-shell min-h-screen text-(--ad-text) [background:var(--ad-canvas)]"><main className="max-w-xl p-12"><h1 className="mb-6 text-2xl">운영 관리</h1><ReadState read={session} />{session.data && <p role="alert">관리자 계정을 확인하지 못했습니다.</p>}<Link to="/" className="admin-button mt-6 justify-center whitespace-nowrap">사이트로 돌아가기</Link></main></div>
}
export default function AdminApp() {
  const auth = useAuth(), location = useLocation()
  if (auth.loading) return null
  if (!auth.user) return <Navigate to="/login" replace state={{ returnTo: location.pathname }} />
  return <AuthorizedAdmin key={auth.user.member.id} memberId={auth.user.member.id} />
}
