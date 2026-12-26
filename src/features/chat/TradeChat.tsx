import { useEffect, useState, useSyncExternalStore } from 'react'
import { switchSide, useSideFold } from '../../shared/ui/SideFold'
import { ChatColumn, ChatOpenButton, useSideChat } from './SideChat'

function wideFrom(width: number) {
  const query = window.matchMedia(`(min-width: ${width}px)`)
  const subscribe = (listener: () => void) => { query.addEventListener('change', listener); return () => query.removeEventListener('change', listener) }
  return () => useSyncExternalStore(subscribe, () => query.matches)
}
const placeKey = 'orne:chat-beside', laptopKey = 'orne:trade-chat-open'
const saved = (key: string) => { try { return localStorage.getItem(key) === '1' } catch { return false } }
const save = (key: string, on: boolean) => { try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key) } catch { /* It holds until the page is left. */ } }
const useThreePanels = wideFrom(1024)
// From here the chart keeps 452px with the list at 280px and the chat at 286px beside it.
const useRoomBeside = wideFrom(1366)
// Below this the chart is small with the chat beside it, so the chat waits as the round button.
const useRoomForAll = wideFrom(1537)

/**
 * The chat beside practice and the Arena. The order ticket moves only when the reader folds or opens the chat:
 * its place is decided once, so a chat the server opens later waits as the round button, and one it closes leaves its place empty.
 * Until the server answers, the place is kept as it was last time on this device, so that loading the page does not move the ticket.
 * On a laptop it starts folded and still opens beside the chart. This device remembers there that it was opened, apart from the fold a wide window shares with the market.
 * Without room beside the page it starts folded and opens over the chart, `ticket` keeping it off the order ticket.
 */
export function TradeChat({ ticket }: { ticket: boolean }) {
  const wide = useThreePanels(), chat = useSideChat(wide), beside = useRoomBeside(), roomy = useRoomForAll()
  const [folded, fold] = useSideFold('chat')
  const [placed, setPlaced] = useState<boolean | null>(null)
  const [over, setOver] = useState(false)
  const [opened, setOpened] = useState(() => saved(laptopKey))
  if (placed === null && chat.known) setPlaced(chat.shown)
  const [before] = useState(() => saved(placeKey))
  useEffect(() => { if (placed !== null) save(placeKey, placed) }, [placed])
  const docked = beside && (placed ?? before) && (roomy ? !folded : opened)
  const open = beside ? docked : over
  const turn = (next: boolean) => {
    if (!beside) { switchSide('chat', () => setOver(next)); return }
    setPlaced(true)
    if (roomy) { fold(!next); return }
    save(laptopKey, next)
    switchSide('chat', () => setOpened(next))
  }
  return <div className={`trade-chat text-foreground ${!beside && ticket ? '[--chat-edge:328px]' : ''}`} data-docked={docked || undefined}>
    <div className="fixed inset-x-0 top-(--ob-header) z-20 hidden h-px bg-(--board-line) md:block" aria-hidden="true" />
    {chat.shown && (open
      ? <ChatColumn live={chat.live} onFold={() => turn(false)} className={beside ? 'top-(--ob-header) right-0 z-10 w-(--rail-right)' : 'top-(--ob-header) right-[var(--chat-edge,0px)] z-20 w-[302px] border-r shadow-[0_8px_28px_color-mix(in_srgb,var(--orne-ink)_16%,transparent)]'} />
      : <ChatOpenButton onOpen={() => turn(true)} />)}
  </div>
}
