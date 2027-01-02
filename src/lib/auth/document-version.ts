import { useEffect, useState } from 'react'
import { isCurrentPolicyVersion, memberDataPolicyVersion, publicPolicyVersion, trialPolicyVersion } from '../policies/signup-documents'
import { apiOrigin } from './client'

/** `unknown`: the server names a document this build does not carry. */
export type DocumentVersion = { status: 'known'; version: string } | { status: 'unknown' } | { status: 'failed' }

/**
 * Development only: `?documents=v3`, `v4`, `v6` or `unknown` shows that version whatever the server says.
 * While it is in the address no signup, rejoin or withdrawal request is sent.
 */
export function previewDocuments(): DocumentVersion | null {
  if (!import.meta.env.DEV) return null
  const name = new URLSearchParams(location.search).get('documents')
  if (name === null) return null
  const version = { v3: trialPolicyVersion, v4: memberDataPolicyVersion, v6: publicPolicyVersion }[name]
  return version ? { status: 'known', version } : { status: 'unknown' }
}

export async function readDocumentVersion(signal?: AbortSignal): Promise<DocumentVersion> {
  const preview = previewDocuments()
  if (preview) return preview
  if (!apiOrigin) return { status: 'known', version: trialPolicyVersion }
  try {
    const timeout = AbortSignal.timeout(10000)
    const response = await fetch(`${apiOrigin}/api/v1/auth/providers`, { credentials: 'omit', cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    if (!response.ok) return { status: 'failed' }
    const version: unknown = (await response.json())?.documentVersion
    if (version == null) return { status: 'known', version: trialPolicyVersion }
    return typeof version === 'string' && isCurrentPolicyVersion(version) ? { status: 'known', version } : { status: 'unknown' }
  } catch { return { status: 'failed' } }
}

/** Read each time a screen opens, since the server can switch while the page stays open. */
export function useDocumentVersion(enabled = true) {
  const [attempt, setAttempt] = useState(0)
  const [read, setRead] = useState<{ attempt: number; value: DocumentVersion }>()
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    void readDocumentVersion(controller.signal).then(value => { if (!controller.signal.aborted) setRead({ attempt, value }) })
    return () => controller.abort()
  }, [enabled, attempt])
  const documents: DocumentVersion | { status: 'loading' } = read?.attempt === attempt ? read.value : { status: 'loading' }
  return { documents, retry: () => setAttempt(value => value + 1) }
}
