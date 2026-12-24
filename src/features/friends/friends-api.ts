import { memberApi } from '../../lib/account/api'
export type FriendStatus = 'none' | 'friend' | 'incoming' | 'outgoing' | 'blocked'
export type FriendAction = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock'
export type FriendPerson = { memberId: string; nickname: string | null; relationship: FriendStatus; requestId: string | null }
export type FriendRequest = { id: string; status: string; peer: FriendPerson }
export type FriendPage = { items: FriendPerson[]; nextCursor: string | null }
export type FriendSummary = { friends: number; incoming: number; outgoing: number; blocked: number }
export type Competition = { id: string; name: string; status: string }
export type FriendRank = { memberId: string; participantId: string; nickname: string | null; rank: number | null; returnPercent: string | null; valuationStatus: string }
export type FriendBoard = { items: FriendRank[]; eligibleCount: number; evaluatedCount: number; nextOffset: number | null; status: string; provisional: boolean; haltedQuoteAt?: string | null; pendingReason?: string | null }
export async function friendPage(view: string, direction: string, q: string, after: string | null, signal: AbortSignal): Promise<FriendPage> {
  const params = new URLSearchParams({ limit: '20' })
  if (after) params.set('after', after)
  if (view === 'find') params.set('q', q)
  if (view === 'requests') params.set('direction', direction)
  const path = view === 'find' ? '/members/search' : view === 'requests' ? '/me/friend-requests' : view === 'blocked' ? '/me/blocks' : '/me/friends'
  if (view === 'requests') {
    const response = await memberApi<{ items: FriendRequest[]; nextCursor: string | null }>(`${path}?${params}`, { signal })
    return { ...response, items: response.items.map(r => ({ ...r.peer, requestId: r.id })) }
  }
  return memberApi<FriendPage>(`${path}?${params}`, { signal })
}
export async function friendAction(person: FriendPerson, action: FriendAction) {
  const target = encodeURIComponent(person.memberId)
  if (action === 'request') return memberApi('/me/friend-requests', { method: 'POST', body: { targetMemberId: person.memberId } })
  if (['accept', 'decline', 'cancel'].includes(action)) {
    if (!person.requestId) throw new Error('Missing request ID')
    return memberApi(`/me/friend-requests/${encodeURIComponent(person.requestId)}${action === 'cancel' ? '' : `/${action}`}`, { method: action === 'cancel' ? 'DELETE' : 'POST' })
  }
  return memberApi(action === 'remove' ? `/me/friends/${target}` : `/me/blocks/${target}`, { method: action === 'block' ? 'PUT' : 'DELETE' })
}
export const getFriendBoard = (id: string, offset = 0, signal?: AbortSignal) => memberApi<FriendBoard>(`/me/competitions/${encodeURIComponent(id)}/friends-leaderboard?limit=20&offset=${offset}`, { signal })
