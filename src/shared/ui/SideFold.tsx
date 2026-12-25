import { useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import './side-fold.css'

type Side = 'news' | 'chat'
const names = { news: '뉴스', chat: '채팅' }
const key = (side: Side) => `orne:fold-${side}`
const saved = (side: Side) => { try { return localStorage.getItem(key(side)) === '1' } catch { return false } }

/** The pressed button goes with the change, so its counterpart takes the focus. */
export function switchSide(side: Side, change: () => void) {
  flushSync(change)
  document.querySelector<HTMLElement>(`[data-side-fold="${side}"]`)?.focus({ preventScroll: true })
}

/** Whether the reader folded one side of the page. This device remembers it for each side. */
export function useSideFold(side: Side) {
  const [folded, setFolded] = useState(() => saved(side))
  const fold = (next: boolean) => {
    try { if (next) localStorage.setItem(key(side), '1'); else localStorage.removeItem(key(side)) } catch { /* It still folds until the page is left. */ }
    switchSide(side, () => setFolded(next))
  }
  return [folded, fold] as const
}

const ring = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--board-steel)'
/** In the header of a side. */
export function SideFoldButton({ side, onFold }: { side: Side; onFold: () => void }) {
  return <button type="button" className={`grid size-8 flex-none cursor-pointer place-items-center rounded-[7px] text-muted hover:bg-(--board-hover) hover:text-foreground ${ring}`} data-side-fold={side} aria-label={`${names[side]} 접기`} aria-expanded="true" onClick={onFold}>
    <svg className={side === 'chat' ? '-scale-x-100' : undefined} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M16 9l-3 3 3 3" /></svg>
  </button>
}

const places = {
  // Inside the page's own gutter, so the board keeps its full width.
  news: 'top-[calc(var(--board-top)+12px)] left-0 z-10 h-20 w-6 rounded-r-lg border border-l-0 border-(--board-line) bg-(--board-panel) text-[13px] font-semibold tracking-[.08em] text-muted [writing-mode:vertical-rl] hover:text-foreground',
  chat: 'right-[calc(var(--chat-edge,0px)+20px)] bottom-5 z-20 size-12 rounded-full bg-(--orne-brand-navy) text-(--orne-paper) shadow-[0_4px_14px_color-mix(in_srgb,var(--orne-ink)_22%,transparent)] dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy) [&_svg]:size-[22px]',
}
/** What is left of a folded side: a tab on the left edge for the news, a round button in the corner for the chat. */
export function SideOpenButton({ side, onOpen, children }: { side: Side; onOpen: () => void; children: ReactNode }) {
  return <button type="button" className={`fixed grid cursor-pointer place-items-center ${ring} ${places[side]}`} data-side-fold={side} aria-label={`${names[side]} 열기`} aria-expanded="false" onClick={onOpen}>
    {children}
  </button>
}
