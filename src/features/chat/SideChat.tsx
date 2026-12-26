import { lazy, Suspense, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { loadChunk } from '../../lib/lazy-with-reload'
import { devExamples, useDevExample } from '../../lib/use-dev-example'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { SideFoldButton, SideOpenButton } from '../../shared/ui/SideFold'
import { ChatIcon } from './ChatIcon'
import { ChatViewers } from './ChatViewers'
import { useChatAccess } from './chat-access'
import { useChatDraft } from './chat-draft'
import './chat.css'

const LiveChatRoom = lazy(() => loadChunk('chat', () => import('./LiveChatRoom')).then(module => ({ default: module.LiveChatRoom })))
// DEV stands here itself: only then does a production build leave the example out.
const ChatExample = import.meta.env.DEV && devExamples ? lazy(() => import('./ChatExample')) : null
// The draft of the friend groups, seen only at ?groups=demo.
const GroupsExample = import.meta.env.DEV && devExamples ? lazy(() => import('../groups/GroupsExample')) : null
const GroupInviteExample = import.meta.env.DEV && devExamples ? lazy(() => import('../groups/GroupInviteExample')) : null
const useGroupsDraft = () => new URLSearchParams(useLocation().search).get('groups') === 'demo'

/** Whether there is a chat to show beside a page, and whether that is settled yet. */
export function useSideChat(enabled = true) {
  const example = useDevExample('chat'), access = useChatAccess(enabled)
  return { live: access.open, shown: enabled && (access.open || example), known: example || access.known }
}

/** The column on the right of a page on a PC. `className` gives its place. */
export function ChatColumn({ live, className, onFold }: { live: boolean; className: string; onFold: () => void }) {
  const draft = useChatDraft(), [viewers, setViewers] = useState<number | null>(null)
  const groups = useGroupsDraft()
  const fold = <SideFoldButton side="chat" onFold={onFold} />
  const room = <ErrorBoundary message="채팅을 표시할 수 없습니다."><Suspense fallback={null}>{live ? <LiveChatRoom draft={draft} onViewers={setViewers} /> : ChatExample && <ChatExample draft={draft} onViewers={setViewers} />}</Suspense></ErrorBoundary>
  return <aside className={`chat-column fixed bottom-0 flex min-w-0 flex-col border-l border-(--board-line) bg-(--board-panel) ${className}`} aria-label="채팅">
    {groups && GroupsExample ? <Suspense fallback={null}><GroupsExample room={room} viewers={<ChatViewers viewers={viewers} />} fold={fold} />{GroupInviteExample && <GroupInviteExample />}</Suspense> : <>
      <header className="chat-header"><div className="flex min-w-0 items-center gap-2"><h2 className="flex-none">채팅</h2><ChatViewers viewers={viewers} /></div>{fold}</header>
      {room}
    </>}
  </aside>
}
export function ChatOpenButton({ onOpen }: { onOpen: () => void }) {
  const groups = useGroupsDraft()
  return <><SideOpenButton side="chat" onOpen={onOpen}><ChatIcon name="chat" /></SideOpenButton>{groups && GroupInviteExample && <Suspense fallback={null}><GroupInviteExample /></Suspense>}</>
}
