import { useEffect, useSyncExternalStore } from 'react'
import { authStore, initializeAuth } from './session'

export function useAuth() {
  const state = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot)
  useEffect(() => { void initializeAuth() }, [])
  return state
}
