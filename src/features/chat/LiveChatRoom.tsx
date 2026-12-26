import { useEffect } from 'react'
import type { ChatDraft } from './chat-draft'
import { ChatRoom } from './ChatRoom'
import { useChat } from './use-chat'

/** The real room. The place that mounts it asks `useChatAccess` first and unmounts it when the chat closes. */
export function LiveChatRoom({ draft, onViewers }: { draft?: ChatDraft; onViewers?: (viewers: number | null) => void }) {
  const { viewers, room } = useChat()
  useEffect(() => { onViewers?.(viewers) }, [viewers, onViewers])
  return <ChatRoom {...room} draft={draft} />
}
