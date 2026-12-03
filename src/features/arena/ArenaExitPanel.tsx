import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'

export function ArenaExitPanel({ id, anchor, title, compact, busy, onClose, children }: {
  id: string; anchor: HTMLButtonElement; title: string; compact?: boolean; busy: boolean; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    if (!ref.current) return
    const panel = ref.current
    const desktop = matchMedia('(min-width: 1024px)')
    const viewport = window.visualViewport
    function position() {
      if (!desktop.matches) {
        panel.style.setProperty('--sheet-bottom', Math.max(0, innerHeight - (viewport ? viewport.height + viewport.offsetTop : innerHeight)) + 'px')
        panel.style.setProperty('--sheet-height', (viewport?.height ?? innerHeight) - 12 + 'px')
        return
      }
      const rect = anchor.getBoundingClientRect()
      const above = rect.top - 16
      const below = innerHeight - rect.bottom - 16
      const upward = above >= 360 || above >= below
      panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) + 'px'
      panel.style.top = upward ? 'auto' : rect.bottom + 6 + 'px'
      panel.style.bottom = upward ? innerHeight - rect.top + 6 + 'px' : 'auto'
      panel.style.maxHeight = Math.max(80, upward ? above : below) + 'px'
    }
    function display() {
      if (panel.open) panel.close()
      panel.removeAttribute('style')
      if (desktop.matches) panel.show()
      else panel.showModal()
      position()
    }
    display()
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(position)
    })
    const workspace = anchor.closest('.terminal-workspace')
    if (workspace) observer.observe(workspace)
    if (anchor.form) observer.observe(anchor.form)
    desktop.addEventListener('change', display)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    viewport?.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      desktop.removeEventListener('change', display)
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      viewport?.removeEventListener('resize', position)
      panel.close()
      if (anchor.isConnected && document.activeElement === document.body) anchor.focus({ preventScroll: true })
    }
  }, [anchor])

  useEffect(() => {
    function outside(event: PointerEvent) {
      const panel = ref.current
      if (busy || !panel || panel.matches(':modal')) return
      if (event.composedPath().includes(anchor)) return
      if (!event.composedPath().includes(panel)) onClose()
    }
    function toggle(event: MouseEvent) {
      event.stopPropagation()
      if (!busy) onClose()
    }
    anchor.addEventListener('click', toggle)
    function escape(event: KeyboardEvent) {
      if (busy || event.key !== 'Escape' || ref.current?.matches(':modal')) return
      onClose()
      anchor.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      anchor.removeEventListener('click', toggle)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [anchor, busy, onClose])

  return <dialog ref={ref} id={id} aria-label={compact ? title : undefined} aria-labelledby={compact ? undefined : titleId} data-compact={compact ? true : undefined} className="feature-dialog arena-exit-panel"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    {!compact && <header><h2 id={titleId}>{title}</h2><button type="button" disabled={busy} aria-label="닫기" onClick={onClose}>×</button></header>}
    {children}
  </dialog>
}
