import type { ReactNode } from 'react'

export function Icon({
  name,
  className = '',
}: {
  name: string
  className?: string
}) {
  return (
    <svg className={`ob-icon ${className}`} aria-hidden="true">
      <use href={`/assets/icons/sprite.svg#${name}`} />
    </svg>
  )
}
export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: string
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="empty-state flex min-h-77.5 flex-col items-center justify-center gap-4 px-5 py-10 text-center max-md:px-1 max-md:py-8" role="status">
      <span className="empty-icon mb-1 grid h-17 w-17 place-items-center rounded-[20px] bg-surface-subtle text-positive">
        <Icon name={icon} />
      </span>
      <h2 className="text-[21px] max-md:text-[19px]">{title}</h2>
      {description && <p className="max-w-92.5 text-[13px] leading-[1.8] text-muted">{description}</p>}
      {children}
    </div>
  )
}
