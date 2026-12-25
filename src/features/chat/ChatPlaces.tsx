import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../../shared/ui/ui'
import { ChatIcon } from './ChatIcon'
import type { ChatMessage } from './chat-types'
import './chat.css'

/** The part of the screen a phone keyboard leaves free. */
function useVisibleArea() {
  const [area, setArea] = useState({ height: window.innerHeight, below: 0 })
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => setArea({ height: viewport.height, below: Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) })
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => { viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update) }
  }, [])
  return { style: { '--chat-visible': `${area.height}px`, '--chat-below': `${area.below}px` } as CSSProperties, keyboard: area.below > 120 }
}

/** The whole screen of a phone, opened from the line above the market. */
export function ChatWindow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { keyboard, style } = useVisibleArea()
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const opener = document.activeElement
    box.current?.focus({ preventScroll: true })
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }) }
  }, [])
  return <section ref={box} tabIndex={-1} className="chat-window" data-keyboard={keyboard || undefined} style={style} aria-label="채팅"
    onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) onClose() }}>
    <header className="chat-header">
      <button type="button" onClick={onClose} aria-label="뒤로"><Icon name="arrow-left" /></button>
      <h2>채팅</h2>
    </header>
    {children}
  </section>
}

/** One line with the latest message. Without `latest` it only names the chat. */
export function ChatStrip({ latest, unseen, onOpen }: { latest?: ChatMessage; unseen: boolean; onOpen: () => void }) {
  return <button type="button" className="chat-strip" onClick={onOpen} aria-label="채팅 열기">
    <ChatIcon name="chat" />
    {latest ? <><strong><bdi>{latest.sender.name}</bdi></strong><span><bdi>{latest.text}</bdi></span></> : <span>채팅</span>}
    {unseen && <i />}<Icon name="chevron-right" />
  </button>
}

/** Beside the market on a PC. It follows the page inside the market's own height, so it never meets the footer. */
export function ChatColumn({ children }: { children: ReactNode }) {
  return <aside className="chat-column" aria-label="채팅"><div className="chat-column-box"><header className="chat-header"><h2>채팅</h2></header>{children}</div></aside>
}
