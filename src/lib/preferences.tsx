import { useEffect, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import ko from '../locales/ko.json'
import { detailAssets } from './detail-assets'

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
function initialSaved(): string[] {
  try {
    const value: unknown = JSON.parse(readPreference('saved') || '[]')
    return Array.isArray(value)
      ? value.filter(
          (id): id is string =>
            typeof id === 'string' && detailAssets.some((asset) => asset.id === id),
        )
      : []
  } catch {
    return []
  }
}
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const locale = 'ko' as const
  const [theme, setTheme] = useState<Theme>(() =>
    readPreference('theme') === 'dark' ? 'dark' : 'light',
  )
  const [saved, setSaved] = useState(initialSaved)
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    persist('locale', locale)
  }, [locale])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#ffffff' : '#10191f')
    persist('theme', theme)
  }, [theme])
  useEffect(() => {
    persist('saved', JSON.stringify(saved))
  }, [saved])
  function toggleSaved(id: string) {
    setSaved((value) =>
      value.includes(id) ? value.filter((item) => item !== id) : [...value, id],
    )
  }
  return (
    <Context
      value={{
        locale,
        theme,
        setTheme,
        timezone: 'Asia/Seoul',
        saved,
        toggleSaved,
        t: (key) => ko[key],
      }}
    >
      {children}
    </Context>
  )
}
