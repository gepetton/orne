import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useToast } from '../../shared/ui/Toast'
import { ChatComposer } from './ChatComposer'
import type { ChatDraft } from './chat-draft'
import { ChatIcon } from './ChatIcon'
import { ChatBlockDialog, ChatMessageMenu, ChatReportDialog } from './ChatMessageActions'
import { priceMove, type ChatMessage, type ChatSendResult, type ChatWriter, type ReportReason, type ReportTarget } from './chat-types'
import './chat.css'

const dayFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' })
const timeFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' })
const day = (message: ChatMessage) => dayFormat.format(new Date(message.at))
const time = (message: ChatMessage) => timeFormat.format(new Date(message.at))
const sameRun = (one: ChatMessage | undefined, other: ChatMessage | undefined) =>
  Boolean(one && other && one.sender.kind === other.sender.kind && one.sender.id === other.sender.id && day(one) === day(other) && time(one) === time(other))

function PriceMoveCard({ name, changeRate }: { name: string; changeRate: string }) {
  const down = changeRate.startsWith('-')
  return <span className="chat-price-move">
    <strong><bdi>{name}</bdi></strong>
    <span className={`numerals ${down ? 'market-down' : 'market-up'}`}>{changeRate.replace('-', '')}% {down ? '하락' : '상승'}</span>
  </span>
}

export type ChatRoomProps = {
  /** Oldest first, without the lines of blocked members. */
  messages: ChatMessage[]
  status: 'loading' | 'ready' | 'failed'
  signedIn: boolean
  /** The reader's own public number, which is unknown until the first line is posted. */
  authorId: string | null
  writer: ChatWriter
  /** Keeps what is being written while the room is off the screen. */
  draft?: ChatDraft
  hasOlder: boolean
  onOlder: () => Promise<void>
  onSend: (text: string, progress: (notice: string) => void) => Promise<ChatSendResult>
  /** These answer with the line to show when they fail, or null. */
  onRemove: (message: ChatMessage) => Promise<string | null>
  onReport: (target: ReportTarget, reason: ReportReason) => Promise<string | null>
  onBlock: (message: ChatMessage) => Promise<string | null>
  onUnblock: (message: ChatMessage) => Promise<string | null>
}

/** The conversation itself. Where it sits on the page is up to the parent, which gives it a height. */
export function ChatRoom({ messages, status, signedIn, authorId, writer, draft, hasOlder, onOlder, onSend, onRemove, onReport, onBlock, onUnblock }: ChatRoomProps) {
  const [showToast] = useToast()
  const list = useRef<HTMLDivElement>(null)
  // The newest line when the reader scrolled up; null while the end is in view.
  const [leftAt, setLeftAt] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ message: ChatMessage; anchor: HTMLElement } | null>(null)
  const [reporting, setReporting] = useState<ReportTarget | null>(null)
  const [blocking, setBlocking] = useState<ChatMessage | null>(null)
  const [blocked, setBlocked] = useState<ChatMessage | null>(null)
  const [readingOlder, setReadingOlder] = useState(false)
  const drawn = useRef<{ first?: ChatMessage; last?: string; height: number }>({ height: 0 })
  const following = useRef(true)
  const newest = messages.at(-1)
  const unseen = leftAt === null ? 0 : messages.filter(message => message.seq > leftAt).length

  const toEnd = () => { const box = list.current; if (box) box.scrollTop = box.scrollHeight }
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    const before = drawn.current, first = messages[0], last = messages.at(-1)
    const wroteNow = last !== undefined && last.id !== before.last && last.sender.kind === 'member' && last.sender.id === authorId
    // Older lines were added above: keep the line being read where it was.
    if (before.first && first && first.seq < before.first.seq && before.last === last?.id) box.scrollTop += box.scrollHeight - before.height
    else if (following.current || wroteNow) box.scrollTop = box.scrollHeight
    following.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48
    drawn.current = { first, last: last?.id, height: box.scrollHeight }
  }, [messages, authorId])
  // A keyboard or a growing input shortens the list; its end stays in view.
  useEffect(() => {
    const box = list.current
    if (!box) return
    const observer = new ResizeObserver(() => { if (following.current) box.scrollTop = box.scrollHeight })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  function followScroll() {
    const box = list.current
    if (!box) return
    following.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48
    setLeftAt(current => following.current ? null : current ?? newest?.seq ?? 0)
  }

  return <div className="chat-room">
    <div className="chat-list-area">
      <div ref={list} className="chat-list" onScroll={followScroll} tabIndex={0} role="log" aria-label="대화">
        {hasOlder && <button type="button" className="chat-older" disabled={readingOlder} onClick={() => { setReadingOlder(true); void onOlder().finally(() => setReadingOlder(false)) }}>이전 글 보기</button>}
        {messages.length === 0 && <div className="chat-empty" aria-busy={status === 'loading' || undefined}>
          <ChatIcon name="chat" />
          <p>{status === 'loading' ? '대화를 불러오고 있어요.' : status === 'failed' ? '대화를 불러오지 못했어요. 다시 시도하고 있어요.' : '아직 올라온 글이 없어요.'}</p>
        </div>}
        <ol>
          {messages.map((message, index) => {
            const previous = messages[index - 1], next = messages[index + 1]
            const mine = message.sender.kind === 'member' && message.sender.id === authorId
            const card = priceMove(message)
            const bot = message.sender.kind === 'bot'
            const opensRun = !sameRun(previous, message)
            return <Fragment key={message.id}>
              {(!previous || day(previous) !== day(message)) && <li className="chat-day">{day(message)}</li>}
              <li className="chat-message" data-mine={mine || undefined} data-bot={bot || undefined} data-opens={opensRun || undefined}>
                {opensRun && !mine && <p className="chat-name"><bdi>{message.sender.name}</bdi></p>}
                <div className="chat-line">
                  <div className="chat-bubble">{card
                    ? <PriceMoveCard {...card} /> : <bdi>{message.text}</bdi>}</div>
                  <div className="chat-side">
                    {message.sender.kind === 'member' && signedIn && <button type="button" className="chat-more" aria-label={`${message.sender.name} 글 메뉴`} aria-haspopup="true"
                      onClick={event => setMenu({ message, anchor: event.currentTarget })}><ChatIcon name="more" /></button>}
                    {!sameRun(message, next) && <time dateTime={message.at}>{time(message)}</time>}
                  </div>
                </div>
              </li>
            </Fragment>
          })}
        </ol>
      </div>
      {leftAt !== null && <button type="button" className="chat-to-end" data-unseen={unseen > 0 || undefined} aria-label={unseen > 0 ? `새 글 ${unseen}개 보기` : '아래로 가기'} onClick={toEnd}>
        {unseen > 0 && <span>새 글 {unseen}개</span>}<ChatIcon name="down" />
      </button>}
    </div>
    {blocked && <p className="chat-blocked" role="status">
      <span><bdi>{blocked.sender.name}</bdi>님을 차단했어요.</span>
      <button type="button" onClick={() => { void onUnblock(blocked).then(failure => { if (failure) showToast(failure); else setBlocked(null) }) }}>차단 해제</button>
      <button type="button" onClick={() => setBlocked(null)}>닫기</button>
    </p>}
    <ChatComposer writer={writer} draft={draft} onSend={onSend} />
    {menu && <ChatMessageMenu key={menu.message.id} anchor={menu.anchor} mine={menu.message.sender.id === authorId} onClose={() => setMenu(null)}
      onRemove={() => { void onRemove(menu.message).then(failure => { if (failure) showToast(failure) }) }}
      onReport={kind => setReporting({ kind, message: menu.message })}
      onBlock={() => setBlocking(menu.message)} />}
    {reporting && <ChatReportDialog target={reporting} onClose={() => setReporting(null)}
      onReport={reason => { setReporting(null); void onReport(reporting, reason).then(failure => showToast(failure ?? '신고했어요.', failure ? 'error' : 'info')) }} />}
    {blocking && <ChatBlockDialog message={blocking} onClose={() => setBlocking(null)}
      onBlock={() => { setBlocking(null); void onBlock(blocking).then(failure => { if (failure) showToast(failure); else setBlocked(blocking) }) }} />}
  </div>
}
