import { useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import ko from '../locales/ko.json'

import { Context } from './preferences-context'

type Theme = 'light' | 'dark'
function readPreference(key: string) {
  try {
    return localStorage.getItem(`orne:${key}`)
  } catch {
    return null
  }
}
function persist(key: string, value: string) {
  try {
    localStorage.setItem(`orne:${key}`, value)
  } catch {
    /* Preferences remain usable in memory when storage is unavailable. */
  }
}
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const locale = 'ko' as const
  const [theme, setTheme] = useState<Theme>(() =>
    readPreference('theme') === 'dark' ? 'dark' : 'light',
  )
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    persist('locale', locale)
  }, [locale])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#ffffff' : '#0b0d10')
    persist('theme', theme)
  }, [theme])
  return (
    <Context
      value={{
        locale,
        theme,
        setTheme,
        timezone: 'Asia/Seoul',
        t: (key) => ko[key],
      }}
    >
      {children}
    </Context>
  )
}
