export function ChartSkeleton({ loading = true, className = 'mt-6 h-[430px]' }: { loading?: boolean; className?: string }) {
  return <div className={`flex flex-col justify-between px-5 py-6 ${className}`} role="status" aria-busy={loading} data-chart-skeleton="true">
    <span className="sr-only">{loading ? '차트를 불러오는 중' : '제공되는 차트 이력이 없습니다'}</span>
    <div aria-hidden="true" className={`flex flex-1 flex-col justify-between pb-6 ${loading ? 'motion-safe:animate-pulse' : ''}`}>
      {[0, 1, 2, 3, 4].map(row => <div key={row} className="flex items-center gap-5"><span className="h-px flex-1 bg-current opacity-[0.06]" /><span className="h-3 w-12 rounded bg-current opacity-[0.07]" /></div>)}
    </div>
    <div aria-hidden="true" className="flex justify-between pr-17">{[0, 1, 2, 3, 4].map(tick => <span key={tick} className="h-3 w-10 rounded bg-current opacity-[0.07]" />)}</div>
  </div>
}
