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
