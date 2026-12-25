import { useAuth } from '../../lib/auth/use-auth'

/** What is being written. The composer reads it when it appears and keeps it up to date. */
export type ChatDraft = { read: () => string; write: (text: string) => void }

function newDraft(): ChatDraft {
  let text = ''
  return { read: () => text, write: next => { text = next } }
}
let kept: { member: string | null; draft: ChatDraft } = { member: null, draft: newDraft() }
function draftOf(member: string | null) {
  if (kept.member !== member) kept = { member, draft: newDraft() }
  return kept.draft
}
/** One draft for every place the chat stands in, so folding or leaving the page keeps it. Another account starts empty. */
export const useChatDraft = () => draftOf(useAuth().user?.member.id ?? null)
