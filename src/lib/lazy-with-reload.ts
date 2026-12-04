export class ChunkLoadError extends Error {}

export function recoverChunk(cause: unknown): never {
  const key = 'orne:chunk-reload'
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1')
      window.location.reload()
    }
  } catch { /* Show the fallback if we cannot persist the reload guard. */ }
  throw new ChunkLoadError('화면 파일을 불러올 수 없습니다.', { cause })
}
