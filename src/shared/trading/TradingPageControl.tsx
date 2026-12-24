type PageData = { loading: boolean; error?: string; next: string | number | null; more: () => void; retry: () => void }

/** A failed read, with the same button wherever practice and the Arena show one. */
export function ReadError({ message, onRetry, disabled = false }: { message: string; onRetry: () => void; disabled?: boolean }) {
  return <div className="activity-page-control" role="alert"><p>{message}</p><button type="button" className="feature-button whitespace-nowrap" disabled={disabled} onClick={onRetry}>다시 불러오기</button></div>
}

/** Below a list read in pages: the next page joins the rows already shown. */
export function TradingPageControl({ data, label }: { data: PageData; label?: string }) {
  if (data.error) return <ReadError message={data.error} disabled={data.loading} onRetry={data.retry} />
  return <div className="activity-page-control">
    {data.loading && <div role="status" aria-label="내역을 불러오는 중" className="space-y-2 motion-safe:animate-pulse"><div aria-hidden="true" className="h-3 w-3/4 rounded bg-line/40" /><div aria-hidden="true" className="h-3 w-1/2 rounded bg-line/40" /></div>}
    {data.next !== null && <button type="button" className="feature-button whitespace-nowrap" aria-label={label && `${label} 더 보기`} disabled={data.loading} onClick={data.more}>더 보기</button>}
  </div>
}

/** Newest orders first, five at a time. */
export function OrderPager({ page, hasNext, disabled = false, onBack, onNext }: { page: number; hasNext: boolean; disabled?: boolean; onBack: () => void; onNext: () => void }) {
  if (page === 1 && !hasNext) return null
  return <nav className="activity-order-pages flex items-center justify-center gap-2 text-[12px]" aria-label="주문 내역 페이지">
    <button type="button" disabled={page === 1} onClick={onBack}>이전</button>
    <span aria-current="page" aria-live="polite">{page}<span className="sr-only"> 페이지</span></span>
    <button type="button" disabled={disabled || !hasNext} onClick={onNext}>다음</button>
  </nav>
}
