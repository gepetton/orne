export function ProfileAvatar({ profile, className = 'my-avatar' }: { profile: { name: string }; className?: string }) {
  return <span className={`${className} profile-avatar-frame`} aria-hidden="true">{Array.from(profile.name.trim())[0] || '나'}</span>
}
