import { useFriends } from './friends-context'

export function FriendRequestBadge({ className = '' }: { className?: string }) {
  const { incomingCount } = useFriends()
  if (incomingCount <= 0) return null
  return <span className={`inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[var(--orne-color-ae2439)] px-1 text-[10px] font-semibold leading-none text-white tabular-nums ${className}`}>
    <span aria-hidden="true">{incomingCount > 99 ? '99+' : incomingCount}</span>
    <span className="sr-only">받은 친구 요청 {incomingCount}개</span>
  </span>
}
