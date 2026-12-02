import { createContext, useContext } from 'react'
export type Profile = { nickname: string | null; updatedAt: string | null }
export const MemberProfileContext = createContext<{
  enabled: boolean; profile: Profile | null; loading: boolean; error: string;
  reload: () => void
} | null>(null)
export function useMemberProfile() {
  const state = useContext(MemberProfileContext)
  if (!state) throw new Error('MemberProfileProvider is required')
  return state
}
