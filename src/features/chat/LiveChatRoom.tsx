import type { ChatDraft } from './chat-draft'
import { ChatRoom } from './ChatRoom'
import { useChat } from './use-chat'

/** The real room. The place that mounts it asks `useChatAccess` first and unmounts it when the chat closes. */
export function LiveChatRoom({ draft }: { draft?: ChatDraft }) { return <ChatRoom {...useChat()} draft={draft} /> }
