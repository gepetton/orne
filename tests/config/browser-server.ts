import { fileURLToPath } from 'node:url'

// Every browser configuration starts Vite from the application root, wherever the configuration lives.
const root = fileURLToPath(new URL('../../', import.meta.url))

export function browserServer(port: number, overrides: Record<string, string> = {}) {
  const inherited = Object.fromEntries(Object.keys(process.env)
    .filter(key => key.startsWith('VITE_'))
    .map(key => [key, '']))
  return {
    command: `npm run dev -- --mode browser-test --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    cwd: root,
    env: {
      ...inherited,
      VITE_API_BASE_URL: 'https://api.orne.test',
      VITE_SUPABASE_URL: 'https://auth.orne.test',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only',
      VITE_SIGNUP_ENABLED: 'true',
      ...overrides,
    },
  }
}
