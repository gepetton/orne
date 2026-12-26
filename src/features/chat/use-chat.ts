import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { memberApi, MemberApiError } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { useAuth } from '../../lib/auth/use-auth'
import { chatEnded, useChatAccess } from './chat-access'
import { ChatFeed } from './chat-feed'
import { chatErrorText, chatRefusal, chatResending, chatUnconfirmed } from './chat-messages'
import type { ChatRoomProps } from './ChatRoom'
import type { ChatMessage, ChatSendResult, ChatWriter } from './chat-types'

type Me = { canWrite: boolean; reason: string | null; until: string | null; authorId: string | null; hiddenAuthors: string[] }
/** `known` stays false until the first answer, so a blocked member's lines never flash by. */
type MeState = { memberId: string; me: Me | null; known: boolean }

const retryLimit = 3
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const longestTimer = 2_147_483_647

function parseMe(value: unknown): Me {
  const source = (value ?? {}) as Record<string, unknown>
  const text = (field: unknown) => typeof field === 'string' ? field : null
  if (typeof source.canWrite !== 'boolean') throw new Error('INVALID_CHAT_STATE')
  return { canWrite: source.canWrite, reason: text(source.reason), until: text(source.until), authorId: text(source.authorId),
    hiddenAuthors: Array.isArray(source.hiddenAuthors) ? source.hiddenAuthors.filter(id => typeof id === 'string') : [] }
}

function useChatMe(memberId: string | null) {
  const [state, setState] = useState<MeState | null>(null)
  const latest = useRef(0)
  const refresh = useCallback(async () => {
    if (!memberId) return
    const turn = ++latest.current
    for (let tries = 0; turn === latest.current; tries++) {
      try {
        const me = parseMe(await memberApi('/me/chat'))
        if (turn === latest.current) setState({ memberId, me, known: true })
        return
      } catch (error) {
        if (turn !== latest.current) return
        setState(current => current?.memberId === memberId ? { ...current, known: true } : { memberId, me: null, known: true })
        if (error instanceof MemberApiError && error.code === 'FEATURE_CLOSED') { chatEnded(); return }
        await wait(Math.max(error instanceof MemberApiError ? error.retryMs ?? 0 : 0, Math.min(30_000, 2000 * 2 ** Math.min(tries, 4))))
      }
    }
  }, [memberId])
  useEffect(() => { void refresh(); return () => { latest.current++ } }, [refresh])
  const mine = state?.memberId === memberId ? state : null
  const until = mine?.me?.canWrite === false ? mine.me.until : null
  useEffect(() => {
    const end = until ? Date.parse(until) : NaN
    if (Number.isNaN(end)) return
    const timer = setTimeout(() => { void refresh() }, Math.min(longestTimer, Math.max(1000, end - Date.now() + 500)))
    return () => clearTimeout(timer)
  }, [until, mine, refresh])
  const change = useCallback((patch: Partial<Me>) => setState(current => current?.me && current.memberId === memberId ? { ...current, me: { ...current.me, ...patch } } : current), [memberId])
  return { me: mine?.me ?? null, known: memberId === null || mine?.known === true, refresh, change }
}

/** The live room while the component that calls this is on screen. Mount it only while the chat is open and visible. */
export function useChat(): { viewers: number | null; room: Omit<ChatRoomProps, 'draft'> } {
  const auth = useAuth()
  const memberId = auth.user?.member.id ?? null
  const { writable } = useChatAccess()
  const [feed] = useState(() => new ChatFeed(chatEnded))
  useEffect(() => feed.start(), [feed])
  const room = useSyncExternalStore(feed.subscribe, feed.getState)
  const { me, known, refresh, change } = useChatMe(memberId)
  // The key of a line whose answer never came: sending the same text again must not post it twice.
  const unanswered = useRef<{ memberId: string; text: string; clientKey: string } | null>(null)

  const hidden = me?.hiddenAuthors
  const messages = useMemo(() => hidden?.length ? room.messages.filter(message => message.sender.kind !== 'member' || !hidden.includes(message.sender.id)) : room.messages, [room.messages, hidden])

  const writer: ChatWriter = !writable ? { state: 'closed', message: chatRefusal('FEATURE_CLOSED') }
    : auth.loading ? { state: 'closed', message: '' }
    : auth.needsSignup ? { state: 'signup' }
    : memberId === null ? { state: 'guest' }
    : room.locked ? { state: 'closed', message: chatRefusal('CHAT_ROOM_LOCKED') }
    : !me ? { state: 'closed', message: known ? chatRefusal('') : '' }
    : me.canWrite ? { state: 'open' }
    : { state: 'closed', message: chatRefusal(me.reason ?? 'FEATURE_CLOSED', me.until) }

  async function send(text: string, progress: (notice: string) => void): Promise<ChatSendResult> {
    if (!memberId) return { posted: false, message: chatErrorText(new MemberApiError(401, 'AUTH_REQUIRED')) }
    const kept = unanswered.current
    const clientKey = kept?.memberId === memberId && kept.text === text ? kept.clientKey : crypto.randomUUID()
    unanswered.current = { memberId, text, clientKey }
    for (let tries = 0; ; tries++) {
      // A retry must never go out under another account.
      if (authStore.getSnapshot().user?.member.id !== memberId) return { posted: false, message: chatErrorText(new MemberApiError(401, 'ACCOUNT_CHANGED')) }
      try {
        const line = await memberApi<ChatMessage & Record<string, unknown>>('/me/chat/rooms/main/messages', { method: 'POST', body: { clientKey, text } })
        unanswered.current = null
        if (line.sender?.id) change({ authorId: line.sender.id })
        feed.posted(line)
        return { posted: true, waitMs: room.slowSeconds * 1000 }
      } catch (error) {
        const refused = error instanceof MemberApiError ? error : null
        if (refused?.code === 'FEATURE_CLOSED') { chatEnded(); return { posted: false, message: chatErrorText(refused) } }
        // No answer and 5xx leave the outcome open, so only the same key may follow.
        if (!refused || refused.status >= 500) {
          if (tries >= retryLimit) return { posted: false, message: chatUnconfirmed }
          progress(chatResending)
          await wait(refused?.retryMs ?? 1000 * 2 ** tries)
          continue
        }
        unanswered.current = null
        if (refused.status === 429) {
          const waitMs = Math.max(1000, refused.retryMs ?? 3000)
          return { posted: false, message: '', waitMs }
        }
        if (refused.code === 'CHAT_ROOM_LOCKED') feed.markLocked()
        if (refused.status === 403) void refresh()
        return { posted: false, message: chatErrorText(refused) }
      }
    }
  }
  /** Runs one action and answers with the line to show when it failed. */
  async function act(path: string, method: string, body?: unknown): Promise<string | null> {
    try { await memberApi(path, { method, body }); return null }
    catch (error) { return chatErrorText(error) }
  }
  const author = (message: ChatMessage) => encodeURIComponent(message.sender.id)
  const line = (message: ChatMessage) => `/me/chat/messages/${encodeURIComponent(message.id)}`

  return { viewers: room.viewers, room: {
    status: known ? room.status : 'loading', messages: known ? messages : [], signedIn: memberId !== null, authorId: me?.authorId ?? null, writer,
    hasOlder: room.hasOlder, onOlder: feed.older, onSend: send,
    onRemove: async message => {
      try { await memberApi(line(message), { method: 'DELETE' }) }
      catch (error) { if (!(error instanceof MemberApiError && error.status === 404)) return chatErrorText(error) }
      feed.forget(message.id)
      return null
    },
    onReport: async ({ kind, message }, reason) => {
      try { await memberApi(kind === 'message' ? `${line(message)}/reports` : `/me/chat/authors/${author(message)}/reports`, { method: 'POST', body: { reason } }); return null }
      catch (error) {
        if (kind === 'message' && error instanceof MemberApiError && error.code === 'RESOURCE_NOT_FOUND') feed.forget(message.id)
        return chatErrorText(error)
      }
    },
    onBlock: async message => {
      const failure = await act(`/me/chat/blocks/${author(message)}`, 'PUT')
      if (failure === null) { change({ hiddenAuthors: [...hidden ?? [], message.sender.id] }); void refresh() }
      return failure
    },
    onUnblock: async message => {
      const failure = await act(`/me/chat/blocks/${author(message)}`, 'DELETE')
      if (failure === null) { change({ hiddenAuthors: (hidden ?? []).filter(id => id !== message.sender.id) }); void refresh() }
      return failure
    },
  } }
}
