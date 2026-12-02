import { useLayoutEffect, useId, useRef, type ReactNode } from 'react'
import './feature-dialog.css'

type FeatureDialogProps = {
  title: ReactNode
  children: ReactNode
  onClose: () => void
  dismissible?: boolean
  variant?: 'standard' | 'confirmation'
  className?: string
}

export function FeatureDialog({
  title, children, onClose, dismissible = true, variant = 'standard', className = '',
}: FeatureDialogProps) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (document.activeElement === document.body && trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])

  return <dialog ref={ref} aria-labelledby={titleId} className={`feature-dialog ${className}`.trim()} data-variant={variant}
    onCancel={event => { event.preventDefault(); if (dismissible) onClose() }}
    onClick={event => {
      if (!dismissible || event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom) onClose()
    }}>
    <header>
      <h2 id={titleId}>{title}</h2>
      {variant === 'standard' && <button type="button" disabled={!dismissible} onClick={onClose} aria-label="닫기">×</button>}
    </header>
    {children}
  </dialog>
}
