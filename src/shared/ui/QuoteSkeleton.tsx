export function QuoteSkeleton({ status, large = false, compact = false }: { status: string; large?: boolean; compact?: boolean }) {
  const label = status === 'loading' ? '가격을 불러오는 중' : status === 'error' ? '가격 수신 오류' : status === 'stale' ? '가격 미제공' : '가격 제공 준비 중'
  if (compact) return <span className="text-muted" role="status" aria-busy={status === 'loading'} data-quote-skeleton={status}>
    <span className="sr-only">{label}</span>
    {status === 'loading'
      ? <span aria-hidden="true" className="inline-block h-2.5 w-10 rounded bg-current opacity-[0.09] motion-safe:animate-pulse" />
      : <span aria-hidden="true">—</span>}
  </span>
  return <span className={`quote-skeleton inline-flex items-center gap-3 ${large ? 'min-h-12' : 'min-h-6'}`} role="status" aria-busy={status === 'loading'} data-quote-skeleton={status}>
    <span className="sr-only">{label}</span>
    <span aria-hidden="true" className={`inline-block rounded bg-current opacity-[0.09] ${large ? 'h-8 w-40' : 'h-4 w-20'} ${status === 'loading' ? 'motion-safe:animate-pulse' : ''}`} />
    <span aria-hidden="true" className={`inline-block rounded bg-current opacity-[0.06] ${large ? 'h-4 w-16' : 'h-3 w-12'} ${status === 'loading' ? 'motion-safe:animate-pulse' : ''}`} />
  </span>
}
