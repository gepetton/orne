import { createContext, useContext } from 'react'
import type { Locale } from './market-data'
import ko from '../locales/ko.json'

type Theme = 'light' | 'dark'
export type TextKey = keyof typeof ko
export interface Preferences {
  locale: Locale
  theme: Theme; setTheme: (value: Theme) => void
  timezone: 'Asia/Seoul'
  saved: string[]; toggleSaved: (id: string) => void
  t: (key: TextKey) => string
}
export const Context = createContext<Preferences | null>(null)
export function usePreferences() {
  const context = useContext(Context)
  if (!context) throw new Error('PreferencesProvider is required')
  return context
}
