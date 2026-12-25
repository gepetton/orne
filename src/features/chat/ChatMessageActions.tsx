import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { reportReasons, type ChatMessage, type ReportReason, type ReportTarget } from './chat-types'

export function ChatMessageMenu({ anchor, mine, onClose, onRemove, onReport, onBlock }: {
  anchor: HTMLElement; mine: boolean; onClose: () => void; onRemove: () => void
  onReport: (kind: ReportTarget['kind']) => void; onBlock: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    if (!menu.matches(':popover-open')) menu.showPopover()
    const button = anchor.getBoundingClientRect(), box = menu.getBoundingClientRect()
    const below = button.bottom + 4
    menu.style.top = `${below + box.height > window.innerHeight - 12 ? Math.max(12, button.top - box.height - 4) : below}px`
    menu.style.left = `${Math.max(12, Math.min(button.left, window.innerWidth - box.width - 12))}px`
    menu.querySelector('button')?.focus()
  }, [anchor])
  const choose = (action: () => void) => () => { onClose(); action() }
  return <div ref={ref} popover="auto" className="chat-menu" role="group" aria-label="글 메뉴" onToggle={event => { if (event.newState === 'closed') onClose() }}>
    {mine ? <button type="button" onClick={choose(onRemove)}>삭제</button> : <>
      <button type="button" onClick={choose(() => onReport('message'))}>글 신고</button>
      <button type="button" onClick={choose(() => onReport('member'))}>회원 신고</button>
      <button type="button" onClick={choose(onBlock)}>차단</button>
    </>}
  </div>
}

export function ChatReportDialog({ target, onClose, onReport }: { target: ReportTarget; onClose: () => void; onReport: (reason: ReportReason) => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const name = useId()
  return <FeatureDialog title={target.kind === 'message' ? '글 신고' : '회원 신고'} onClose={onClose} className="chat-dialog">
    <form className="feature-dialog-content" onSubmit={event => { event.preventDefault(); if (reason) onReport(reason) }}>
      <p className="chat-dialog-subject"><bdi>{target.message.sender.name}</bdi>{target.kind === 'message' && <span>{target.message.text}</span>}</p>
      <fieldset>
        <legend className="sr-only">신고 이유</legend>
        {(Object.keys(reportReasons) as ReportReason[]).map(key => <label key={key}>
          <input type="radio" name={name} value={key} checked={reason === key} onChange={() => setReason(key)} />{reportReasons[key]}
        </label>)}
      </fieldset>
      <div className="chat-dialog-actions">
        <button type="button" onClick={onClose}>취소</button>
        <button type="submit" data-main="" disabled={!reason}>신고하기</button>
      </div>
    </form>
  </FeatureDialog>
}

export function ChatBlockDialog({ message, onClose, onBlock }: { message: ChatMessage; onClose: () => void; onBlock: () => void }) {
  return <FeatureDialog title="이 회원을 차단할까요?" variant="confirmation" onClose={onClose} className="chat-dialog">
    <div className="feature-dialog-content">
      <p><bdi>{message.sender.name}</bdi>님의 글이 보이지 않아요. 친구라면 친구 관계도 끊겨요.</p>
      <div className="chat-dialog-actions">
        <button type="button" onClick={onClose}>취소</button>
        <button type="button" data-main="" onClick={onBlock}>차단하기</button>
      </div>
    </div>
  </FeatureDialog>
}
