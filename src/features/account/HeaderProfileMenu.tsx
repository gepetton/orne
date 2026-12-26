import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMemberProfile } from '../../lib/account/profile-context'
import { ProfileAvatar } from '../../shared/ui/ProfileAvatar'
import { useFriends } from '../friends/friends-context'

export function HeaderProfileMenu({ onSignOut }: { onSignOut: () => void }) {
  const member = useMemberProfile()
  const profile = { name: member.profile?.nickname || '' }
  const { incomingCount, error } = useFriends()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <div ref={root} className="header-profile relative" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button ref={trigger} type="button" className="header-profile-trigger flex size-11 cursor-pointer items-center justify-center rounded-full p-1.25 md:size-8 md:p-0" aria-label="프로필 메뉴" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <ProfileAvatar profile={profile} className="header-avatar md:size-[26px] md:text-[12px]" />
    </button>
    {open && <div id={id} className="header-profile-dropdown absolute w-46 [box-shadow:0_12px_36px_color-mix(in_srgb,var(--orne-brand-graphite)_12%,transparent)]">
      <div className="header-profile-identity mb-1.25 items-center gap-2.75"><ProfileAvatar profile={profile} className="header-avatar" /><strong>{profile.name || '닉네임 확인 불가'}</strong></div>
      <nav aria-label="계정 메뉴">
        <Link to="/me" onClick={() => setOpen(false)}>내 활동</Link>
        <Link to="/friends" onClick={() => setOpen(false)}>친구{incomingCount > 0 && <span aria-label={`받은 요청 ${incomingCount}개`}>{incomingCount}</span>}</Link>
        <Link to="/me/account" onClick={() => setOpen(false)}>계정 관리</Link>
      </nav>
      {error && <p role="status">친구 요청 수를 확인하지 못했어요.</p>}
      <div className="header-profile-exit mt-1.5"><button type="button" onClick={() => { setOpen(false); onSignOut() }}>로그아웃</button></div>
    </div>}
  </div>
}
