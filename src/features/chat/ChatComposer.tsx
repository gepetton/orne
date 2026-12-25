import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChatIcon } from './ChatIcon'
import type { ChatDraft } from './chat-draft'
import { chatLineLimit, chatTextLimit, type ChatSendResult, type ChatWriter } from './chat-types'

/** A refused line stays in the box. `onSend` can report progress while it tries again. */
export function ChatComposer({ writer, draft, onSend }: { writer: ChatWriter; draft?: ChatDraft; onSend: (text: string, progress: (notice: string) => void) => Promise<ChatSendResult> }) {
  const location = useLocation()
  const [text, setText] = useState(() => draft?.read() ?? '')
  const [refusal, setRefusal] = useState('')
  const [waitSeconds, setWaitSeconds] = useState(0)
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const noticeId = useId()
  useLayoutEffect(() => {
    const box = input.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [text])

  useEffect(() => {
    if (waitSeconds <= 0) return
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [waitSeconds])

  if (writer.state === 'guest' || writer.state === 'signup') return <div className="chat-composer-closed">
    <p>{writer.state === 'guest' ? '로그인하면 대화에 참여할 수 있어요.' : '가입을 마치면 대화에 참여할 수 있어요.'}</p>
    {writer.state === 'guest'
      ? <Link className="chat-login" to="/login" state={{ returnTo: location.pathname + location.search + location.hash }}>로그인</Link>
      : <Link className="chat-login" to="/signup">가입</Link>}
  </div>
  if (writer.state === 'closed') return <div className="chat-composer-closed"><p role="status">{writer.message}</p></div>

  const length = [...text].length
  const tooLong = length > chatTextLimit
  const tooManyLines = text.split('\n').length > chatLineLimit
  const notice = tooManyLines ? `${chatLineLimit}줄까지 쓸 수 있어요.` : waitSeconds > 0 ? `${waitSeconds}초 뒤에 다시 보낼 수 있어요.` : refusal
  const sendable = text.trim() !== '' && !tooLong && !tooManyLines && !sending && waitSeconds <= 0
  async function send() {
    if (!sendable) return
    setSending(true)
    const result = await onSend(text, setRefusal)
    setSending(false)
    setRefusal(result.posted ? '' : result.message)
    setWaitSeconds(Math.ceil((result.waitMs ?? 0) / 1000))
    if (result.posted) {
      setText('')
      draft?.write('')
    }
    input.current?.focus()
  }
  return <form className="chat-composer" onSubmit={event => { event.preventDefault(); void send() }}>
    {notice && <p id={noticeId} className="chat-composer-notice" role="alert">{notice}</p>}
    <div className="chat-composer-box">
      <textarea ref={input} rows={1} value={text} placeholder="메시지 쓰기" aria-label="메시지" readOnly={sending} aria-describedby={notice ? noticeId : undefined}
        aria-invalid={tooLong || tooManyLines || undefined}
        onChange={event => { setText(event.target.value); draft?.write(event.target.value); setRefusal('') }}
        onKeyDown={event => {
          // Enter also confirms a Korean syllable still being composed, and is a line break on a touch keyboard.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || window.matchMedia('(pointer: coarse)').matches) return
          event.preventDefault()
          void send()
        }} />
      {length > 0 && <span className="chat-length numerals" data-over={tooLong || undefined} aria-label={`${chatTextLimit}자 중 ${length}자`}>{length}/{chatTextLimit}</span>}
      <button type="submit" className="chat-send" disabled={!sendable} aria-label="보내기"><ChatIcon name="send" /></button>
    </div>
  </form>
}
