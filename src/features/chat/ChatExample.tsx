import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { ChatDraft } from './chat-draft'
import { ChatRoom } from './ChatRoom'
import { exampleFew, exampleMemberId, exampleMessages, exampleOlder } from './chat-example'
import { chatRefusal } from './chat-messages'
import type { ChatWriter } from './chat-types'

/*
 * DEVELOPMENT ONLY. The chat column with a fixed example conversation; nothing is sent.
 * ?chat=b shows it, &talk=few|empty picks the conversation and
 * &write=guest|new|consent|restricted|suspended|locked the state of the input. ?chat=off ends it.
 */
const closed = (code: string, until?: string): ChatWriter => ({ state: 'closed', message: chatRefusal(code, until) })
const writers: Record<string, ChatWriter> = {
  guest: { state: 'guest' }, signup: { state: 'signup' }, new: closed('CHAT_NEW_MEMBER'), consent: closed('CHAT_CONSENT_REQUIRED'),
  restricted: closed('CHAT_RESTRICTED', '2026-12-27T06:00:00Z'), suspended: closed('MEMBER_SUSPENDED'), locked: closed('CHAT_ROOM_LOCKED'),
}

/** An example number that moves a little every 3 to 6 seconds. */
function useExampleViewers(onViewers?: (viewers: number | null) => void) {
  useEffect(() => {
    let viewers = 128, timer: ReturnType<typeof setTimeout>
    const next = () => {
      onViewers?.(viewers)
      viewers = Math.max(1, viewers + Math.floor(Math.random() * 9) - 4)
      timer = setTimeout(next, 3000 + Math.random() * 3000)
    }
    next()
    return () => { clearTimeout(timer); onViewers?.(null) }
  }, [onViewers])
}

export default function ChatExample({ draft, onViewers }: { draft?: ChatDraft; onViewers?: (viewers: number | null) => void }) {
  useExampleViewers(onViewers)
  const params = new URLSearchParams(useLocation().search)
  const talk = params.get('talk'), writer = writers[params.get('write') ?? ''] ?? { state: 'open' }
  const [messages, setMessages] = useState(talk === 'empty' ? [] : talk === 'few' ? exampleFew : exampleMessages)
  const [older, setOlder] = useState(talk === null)
  const [blocked, setBlocked] = useState<string[]>([])
  const guest = writer.state === 'guest'
  return <ChatRoom draft={draft} status="ready" messages={messages.filter(message => !blocked.includes(message.sender.id))} writer={writer}
    signedIn={!guest} authorId={guest ? null : exampleMemberId}
    hasOlder={older} onOlder={async () => { setOlder(false); setMessages(list => [...exampleOlder, ...list]) }}
    onSend={async text => {
      const last = messages.at(-1)
      if (last?.sender.id === exampleMemberId && last.text === text) return { posted: false, message: chatRefusal('CHAT_TEXT_REPEATED') }
      const seq = Math.max(100, last?.seq ?? 0) + 1
      setMessages(list => [...list, { id: `example-${seq}`, seq, change: seq, sender: { kind: 'member', id: exampleMemberId, name: '조용한 여우' }, text, data: null, at: new Date().toISOString() }])
      return { posted: true }
    }}
    onRemove={async message => { setMessages(list => list.filter(item => item.id !== message.id)); return null }}
    onReport={async () => null}
    onBlock={async message => { setBlocked(list => [...list, message.sender.id]); return null }}
    onUnblock={async message => { setBlocked(list => list.filter(id => id !== message.sender.id)); return null }} />
}
