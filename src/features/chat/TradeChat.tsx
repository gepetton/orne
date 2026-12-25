import { useState, useSyncExternalStore } from 'react'
import { switchSide, useSideFold } from '../../shared/ui/SideFold'
import { ChatColumn, ChatOpenButton, useSideChat } from './SideChat'

function wideFrom(width: number) {
  const query = window.matchMedia(`(min-width: ${width}px)`)
  const subscribe = (listener: () => void) => { query.addEventListener('change', listener); return () => query.removeEventListener('change', listener) }
  return () => useSyncExternalStore(subscribe, () => query.matches)
}
const useThreePanels = wideFrom(1024)
// From here the chart keeps 480px with the list at 228px and the chat at 286px beside it.
const useRoomBeside = wideFrom(1366)

/**
 * The chat beside practice and the Arena. The order ticket moves only when the reader folds or opens the chat:
 * its place is decided once, so a chat the server opens later waits as the round button, and one it closes leaves its place empty.
 * Without room beside the page it starts folded and opens over the chart, `ticket` keeping it off the order ticket.
 */
export function TradeChat({ ticket }: { ticket: boolean }) {
  const chat = useSideChat(useThreePanels()), beside = useRoomBeside()
  const [folded, fold] = useSideFold('chat')
  const [placed, setPlaced] = useState<boolean | null>(null)
  const [over, setOver] = useState(false)
  if (placed === null && chat.known) setPlaced(chat.shown)
  const docked = beside && placed === true && !folded
  const open = beside ? docked : over
  const turn = (next: boolean) => {
    if (!beside) { switchSide('chat', () => setOver(next)); return }
    setPlaced(true)
    fold(!next)
  }
  return <div className={`trade-chat text-foreground ${!beside && ticket ? '[--chat-edge:calc(max(28px,50%-600px)+304px)]' : ''}`} data-docked={docked || undefined}>
    {chat.shown && (open
      ? <ChatColumn live={chat.live} onFold={() => turn(false)} className={beside ? 'top-(--ob-header) right-0 z-10 w-(--rail-right)' : 'top-(--ob-header) right-[var(--chat-edge,0px)] z-20 w-[302px] border-r shadow-[0_8px_28px_color-mix(in_srgb,var(--orne-ink)_16%,transparent)]'} />
      : <ChatOpenButton onOpen={() => turn(true)} />)}
  </div>
}
