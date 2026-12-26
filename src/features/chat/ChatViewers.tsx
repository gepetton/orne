/** The red light of a room on air and how many follow it now. Nothing shows while the number is not known. */
export function ChatViewers({ viewers }: { viewers: number | null }) {
  if (viewers === null) return null
  const count = viewers.toLocaleString('ko-KR')
  return <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-6 text-muted tabular-nums">
    <i className="size-2 flex-none animate-[live-dot_1.6s_ease-in-out_infinite] rounded-full bg-(--ob-market-up) motion-reduce:animate-none" aria-hidden="true" />
    <span className="truncate" aria-hidden="true">{count}</span><span className="sr-only">지금 {count}명이 보고 있어요</span>
  </span>
}
