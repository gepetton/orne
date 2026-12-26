import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './ui'
import './info-popover.css'

export function InfoPopover({ label, title, className = '', iconOnly = false, hover = false, children }: {
  label: string; title: string; className?: string; iconOnly?: boolean; hover?: boolean
  children: ReactNode | ((open: boolean, close: () => void) => ReactNode)
}) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  function position() {
    const trigger = triggerRef.current
    const panel = panelRef.current
    if (!trigger || !panel) return
    const anchor = trigger.getBoundingClientRect()
    const header = parseFloat(getComputedStyle(trigger).getPropertyValue('--ob-header')) || 64
    if (anchor.bottom < header || anchor.top > window.innerHeight) {
      panel.hidePopover()
      return
    }
    const below = anchor.bottom + 8
    panel.style.left = `${Math.max(16, Math.min(anchor.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 16))}px`
    panel.style.top = `${below + panel.offsetHeight <= window.innerHeight - 16 ? below : Math.max(16, anchor.top - panel.offsetHeight - 8)}px`
    panel.style.visibility = 'visible'
  }

  useEffect(() => {
    if (!open) return
    const observer = new ResizeObserver(position)
    if (panelRef.current) observer.observe(panelRef.current)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])

  const pinned = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  function scheduleClose() {
    clearTimeout(timer.current)
    if (hover && !pinned.current) timer.current = setTimeout(() => panelRef.current?.hidePopover(), 180)
  }
  return <>
    <button ref={triggerRef} type="button" className={`price-guide-trigger ${className}`} popoverTarget={id}
      aria-label={iconOnly ? label : undefined} aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
      onPointerEnter={event => {
        if (hover && event.pointerType === 'mouse') {
          clearTimeout(timer.current)
          panelRef.current?.showPopover()
        }
      }} onPointerLeave={scheduleClose} onClick={event => {
        if (!hover) return
        event.preventDefault()
        clearTimeout(timer.current)
        if (pinned.current) panelRef.current?.hidePopover()
        else { pinned.current = true; panelRef.current?.showPopover() }
      }}>
      {!iconOnly && <span>{label}</span>}<Icon name="info" />
    </button>
    {createPortal(<div ref={panelRef} id={id} popover="auto" role="dialog" aria-labelledby={`${id}-title`}
      className="price-guide-popover invisible inset-auto m-0 max-h-[calc(100dvh-32px)] w-75 max-w-[calc(100vw-32px)] overflow-auto [box-shadow:0_6px_24px_color-mix(in_srgb,var(--orne-brand-graphite)_9.41176470588%,transparent)] [background:var(--ob-surface)]" onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={scheduleClose}
      onToggle={event => {
        const isOpen = event.newState === 'open'
        setOpen(isOpen)
        if (isOpen) position()
        else {
          pinned.current = false
          if (panelRef.current) panelRef.current.style.visibility = 'hidden'
        }
      }}>
      <h2 id={`${id}-title`}>{title}</h2>
      {typeof children === 'function' ? children(open, () => panelRef.current?.hidePopover()) : children}
    </div>, document.body)}
  </>
}
