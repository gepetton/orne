import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests', testMatch: 'auth.spec.ts', timeout: 30000, workers: 2,
  use: { baseURL: 'http://127.0.0.1:5184', browserName: 'chromium', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev -- --port 5184', url: 'http://127.0.0.1:5184', reuseExistingServer: false,
    env: { VITE_SIGNUP_ENABLED: 'true', VITE_API_BASE_URL: 'https://api.orne.test', VITE_SUPABASE_URL: 'https://auth.orne.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only' },
  },
})
