import { lazy, Suspense } from 'react'
import { loadChunk } from '../../lib/lazy-with-reload'
import { devExamples, useDevExample } from '../../lib/use-dev-example'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { SideFoldButton, SideOpenButton } from '../../shared/ui/SideFold'
import { ChatIcon } from './ChatIcon'
import { useChatAccess } from './chat-access'
import { useChatDraft } from './chat-draft'
import './chat.css'

const LiveChatRoom = lazy(() => loadChunk('chat', () => import('./LiveChatRoom')).then(module => ({ default: module.LiveChatRoom })))
// DEV stands here itself: only then does a production build leave the example out.
const ChatExample = import.meta.env.DEV && devExamples ? lazy(() => import('./ChatExample')) : null

/** Whether there is a chat to show beside a page, and whether that is settled yet. */
export function useSideChat(enabled = true) {
  const example = useDevExample('chat'), access = useChatAccess(enabled)
  return { live: access.open, shown: enabled && (access.open || example), known: example || access.known }
}

/** The column on the right of a page on a PC. `className` gives its place. */
export function ChatColumn({ live, className, onFold }: { live: boolean; className: string; onFold: () => void }) {
  const draft = useChatDraft()
  return <aside className={`chat-column fixed bottom-0 flex min-w-0 flex-col border-l border-(--board-line) bg-(--board-panel) ${className}`} aria-label="채팅">
    <header className="chat-header"><h2>채팅</h2><SideFoldButton side="chat" onFold={onFold} /></header>
    <ErrorBoundary message="채팅을 표시할 수 없습니다."><Suspense fallback={null}>{live ? <LiveChatRoom draft={draft} /> : ChatExample && <ChatExample draft={draft} />}</Suspense></ErrorBoundary>
  </aside>
}
export function ChatOpenButton({ onOpen }: { onOpen: () => void }) {
  return <SideOpenButton side="chat" onOpen={onOpen}><ChatIcon name="chat" /></SideOpenButton>
}
