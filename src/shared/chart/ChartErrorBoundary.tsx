import type { ReactNode } from 'react'
import { ErrorBoundary } from '../ui/ErrorBoundary'

export function ChartErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary message="차트를 표시할 수 없습니다.">{children}</ErrorBoundary>
}
