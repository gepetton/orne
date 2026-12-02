import { createContext, useContext } from 'react'
import type { Competition, FriendBoard, FriendSummary } from './friends-api'
export const FriendsContext = createContext<{
  enabled: boolean; summary: FriendSummary | null; incomingCount: number; revision: number;
  loading: boolean; error: string; refresh: () => Promise<void>;
  competition: Competition | null; board: FriendBoard | null; boardLoading: boolean; boardError: string;
} | null>(null)
export function useFriends() {
  const context = useContext(FriendsContext)
  if (!context) throw new Error('FriendsProvider is required')
  return context
}
