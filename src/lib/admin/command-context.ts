import type { FinanceResultKind } from './finance'
import { createContext, useContext } from 'react'
export type CommandDraft = { title: string; path: string; body: Record<string, unknown>; before?: Record<string, unknown>; resultKind?: FinanceResultKind; warning?: string }
export const AdminCommands = createContext<{ revision: number; locked: boolean; propose: (draft: CommandDraft) => void } | null>(null)
export function useAdminCommands() {
  const value = useContext(AdminCommands)
  if (!value) throw new Error('ADMIN_CONTEXT_REQUIRED')
  return value
}
