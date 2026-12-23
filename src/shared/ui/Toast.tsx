import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './toast.css'

type Tone = 'info' | 'error'
type Toast = { id: number; message: string; tone: Tone; duration: number }
export type ShowToast = (message: string, tone?: Tone, duration?: number) => void
export type HideToast = (message?: string) => void

const defaultDuration = 4000
const ToastContext = createContext<{ show: ShowToast; hide: HideToast }>({ show: () => {}, hide: () => {} })

// A modal dialog puts the rest of the page behind it, so the notice joins the topmost open dialog.
function ToastView({ toast }: { toast: Toast }) {
  const [host, setHost] = useState<Element | null>(null)
  useLayoutEffect(() => {
    const open = document.querySelectorAll('dialog[open]')
    setHost(open[open.length - 1] ?? document.body)
  }, [toast.id])
  return host && createPortal(
    <div className="orne-toast pointer-events-none z-100" role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.message}</div>,
    host,
  )
}

/** The one notice of the whole app. A newer notice replaces the current one and restarts its timer. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.duration)
    return () => window.clearTimeout(timer)
  }, [toast])
  const show = useCallback<ShowToast>((message, tone = 'error', duration = defaultDuration) => {
    setToast(previous => ({ id: (previous?.id ?? 0) + 1, message, tone, duration }))
  }, [])
  // Without a message, hides whatever is shown. With one, hides only that notice.
  const hide = useCallback<HideToast>(message => setToast(previous => !message || previous?.message === message ? null : previous), [])
  const value = useMemo(() => ({ show, hide }), [show, hide])
  return <ToastContext.Provider value={value}>
    {children}
    {toast && <ToastView key={toast.id} toast={toast} />}
  </ToastContext.Provider>
}

export function useToast() {
  const { show, hide } = useContext(ToastContext)
  return [show, hide] as const
}

/**
 * Shows a notice each time a condition's message appears or changes, such as an input check or a paused state,
 * and takes that notice down once the condition clears.
 */
export function useToastWhen(message: string | null | undefined | false, tone: Tone = 'error', duration?: number) {
  const [show, hide] = useToast()
  const shown = useRef('')
  useEffect(() => {
    if (message) { show(message, tone, duration); shown.current = message }
    else if (shown.current) { hide(shown.current); shown.current = '' }
  }, [message, show, hide, tone, duration])
}
