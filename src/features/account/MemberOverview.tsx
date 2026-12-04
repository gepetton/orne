import { Link } from 'react-router-dom'
import { useMemberProfile } from '../../lib/account/profile-context'
import { Icon } from '../../shared/ui/ui'
import { ProfileAvatar } from '../../shared/ui/ProfileAvatar'
import { FriendRequestBadge } from '../friends/FriendRequestBadge'

const destinations = [
  { href: '/friends', label: '친구', icon: 'users' },
  { href: '/me', label: '내 활동', icon: 'chart-no-axes-combined' },
  { href: '/me/account', label: '계정 관리', icon: 'settings' },
]

export function MemberOverview({ signedIn }: { signedIn: boolean }) {
  const member = useMemberProfile()
  const nickname = member.profile?.nickname
  return <section className="member-overview mx-auto max-w-[480px] py-4 sm:py-6" aria-labelledby="member-overview-title">
    <h1 id="member-overview-title" className="mb-5 text-[24px] font-bold tracking-tight">내 정보</h1>
    {signedIn && nickname && <div className="mb-4 flex min-w-0 items-center gap-3">
      <ProfileAvatar profile={{ name: nickname }} className="header-avatar" />
      <span className="text-base font-semibold break-all">{nickname}</span>
    </div>}
    {signedIn && !nickname && member.loading && <div role="status" className="mb-4 flex h-[34px] items-center">
      <span className="sr-only">닉네임을 불러오는 중</span>
      <span className="h-5 w-24 rounded bg-line" aria-hidden="true" />
    </div>}
    {!signedIn && <div className="mb-5">
      <p className="mb-4 text-sm text-muted">로그인하면 친구와 내 활동을 확인할 수 있어요.</p>
      <Link className="feature-button primary min-h-11 whitespace-nowrap" to="/login" state={{ returnTo: '/me/overview' }}>로그인</Link>
    </div>}
    <nav aria-label="내 정보 메뉴">
      <ul className="divide-y divide-line border-y border-line">{destinations.map(({ href, icon, label }) => <li key={href}>
        <Link to={href} className="flex min-h-14 items-center gap-3 px-1 text-[15px] font-medium hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color:var(--orne-brand-steel)]">
          <Icon name={icon} className="size-5 shrink-0 text-muted" />
          <span className="flex-1">{label}</span>
          {href === '/friends' && <FriendRequestBadge />}
          <Icon name="chevron-right" className="size-4 shrink-0 text-muted" />
        </Link>
      </li>)}</ul>
    </nav>
  </section>
}
