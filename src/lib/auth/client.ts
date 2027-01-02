import '../migrate-brand-storage'
import { createClient } from '@supabase/supabase-js'

export const authStorageKey = 'orne:auth:v1'
const api = import.meta.env.VITE_API_BASE_URL?.trim()
const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
function origin(value: string | undefined): string | null {
  if (!value) return null
  try {
    const parsed = new URL(value)
    if (parsed.username || parsed.password || parsed.search || parsed.hash || !['', '/'].includes(parsed.pathname)) return null
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) return null
    return parsed.origin
  } catch { return null }
}
// With a developer key the dev server passes API calls on (tools/local-api.ts). A build never takes this branch.
export const localApi = import.meta.env.DEV && !!import.meta.env.ORNE_LOCAL_API && typeof window !== 'undefined'
export const apiOrigin = localApi ? window.location.origin : origin(api)
const supabaseOrigin = origin(url)
export const authClient = apiOrigin && supabaseOrigin && key?.startsWith('sb_publishable_')
  ? createClient(supabaseOrigin, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storageKey: authStorageKey },
  }) : null
