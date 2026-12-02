/* eslint-disable react-hooks/exhaustive-deps -- The numeric generation ref is deliberately invalidated on cleanup, not a DOM ref. */
/* eslint-disable react/set-state-in-effect -- Reset loading and stale results when the external API request changes. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { memberApi, memberError } from './api'
import { MemberProfileContext, type Profile } from './profile-context'
export function MemberProfileProvider({ memberId, children }: { memberId: string | null; children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(!!memberId)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const reload = useCallback(async () => {
    if (!memberId) return
    const version = ++revision.current
    setLoading(true); setError('')
    try { const value = await memberApi<Profile>('/me/profile'); if (version === revision.current) setProfile(value) }
    catch (e) { if (version === revision.current) setError(memberError(e)) }
    finally { if (version === revision.current) setLoading(false) }
  }, [memberId])
  useEffect(() => { void reload(); return () => { revision.current++ } }, [reload])
  return <MemberProfileContext value={{ enabled: !!memberId, profile, loading, error, reload: () => { void reload() } }}>{children}</MemberProfileContext>
}
