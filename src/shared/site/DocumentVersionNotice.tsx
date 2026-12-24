import type { DocumentVersion } from '../../lib/auth/document-version'

/** Stands where a versioned document or consent belongs until its version is certain. */
export function DocumentVersionNotice({ status, onRetry }: { status: Exclude<DocumentVersion['status'], 'known'> | 'loading'; onRetry: () => void }) {
  if (status === 'loading') return <div role="status" aria-label="안내를 불러오는 중" className="min-h-40 space-y-3 py-2 motion-safe:animate-pulse">
    {['w-3/4', 'w-full', 'w-1/2'].map(width => <div key={width} aria-hidden="true" className={`h-4 rounded bg-line/40 ${width}`} />)}
  </div>
  const unknown = status === 'unknown'
  return <div role="alert" className="py-2 text-sm leading-7">
    <p>{unknown ? '안내가 새 버전으로 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.' : '안내를 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.'}</p>
    <button type="button" className="mt-3 inline-flex min-h-11 cursor-pointer items-center underline" onClick={unknown ? () => window.location.reload() : onRetry}>{unknown ? '새로고침' : '다시 시도'}</button>
  </div>
}
