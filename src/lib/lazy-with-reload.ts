export class ChunkLoadError extends Error {}

const storageKey = 'orne:chunk-reload'

function readRecovered(): string[] {
  const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function writeRecovered(ids: string[]) {
  if (ids.length) sessionStorage.setItem(storageKey, JSON.stringify(ids))
  else sessionStorage.removeItem(storageKey)
}

/**
 * Loads a lazy chunk and reloads the tab once per chunk when a stale deployment removed it.
 * The record for a chunk is cleared after it loads, so the next deployment can recover again,
 * while a chunk that still fails after its reload shows the fallback instead of reloading forever.
 */
export function loadChunk<T>(id: string, load: () => Promise<T>): Promise<T> {
  return load().then(module => {
    try {
      const recovered = readRecovered()
      if (recovered.includes(id)) writeRecovered(recovered.filter(item => item !== id))
    } catch { /* A missing record only disables the next automatic recovery. */ }
    return module
  }, (cause: unknown) => {
    try {
      const recovered = readRecovered()
      if (!recovered.includes(id)) {
        writeRecovered([...recovered, id])
        window.location.reload()
      }
    } catch { /* Show the fallback if we cannot persist the reload guard. */ }
    throw new ChunkLoadError('화면 파일을 불러올 수 없습니다.', { cause })
  })
}
