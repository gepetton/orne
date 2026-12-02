// Run before preferences and Supabase initialize. New values always win.
// Remove legacy values after a successful copy so reload cannot resurrect logout.
for (const [storageName, keys] of [
  ['localStorage', ['locale', 'theme', 'timezone', 'saved', 'auth:v1', 'auth:v1-code-verifier', 'auth:v1-user']],
  ['sessionStorage', ['scroll', 'expanded-indicators', 'auth:return', 'arena-preview']],
] as const) {
  for (const key of keys) {
    for (const prefix of ['oreunae', 'offbell']) {
      // OFFBELL predates authentication; never promote a demo into a session.
      if (prefix === 'offbell' && (key.startsWith('auth:') || key === 'arena-preview')) continue
      try {
        const storage = window[storageName]
        const previous = `${prefix}:${key}`
        const current = `orne:${key}`
        const value = storage.getItem(previous)
        if (value === null) continue
        if (storage.getItem(current) === null) storage.setItem(current, value)
        storage.removeItem(previous)
      } catch { /* Storage denial must not prevent the public service from opening. */ }
    }
  }
}
try {
  sessionStorage.removeItem('oreunae:demo-signed-in')
  sessionStorage.removeItem('oreunae:demo-login')
} catch { /* Optional legacy preview state. */ }
