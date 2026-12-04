export function TradingPageControl({ data, label }: { data: { loading: boolean; error?: string; previous: boolean; next: string | number | null; reload: () => void; back: () => void; more: () => void }; label: string }) {
  if (data.loading || (!data.error && !data.previous && data.next == null)) return null
  return <div className="my-3">{data.error ? <p role="alert">{data.error} <button onClick={data.reload}>다시 확인</button></p> : <nav className="leaderboard-pagination items-center" aria-label={label}><button disabled={!data.previous} onClick={data.back}>이전</button><button disabled={data.next == null} onClick={data.more}>다음</button></nav>}</div>
}
