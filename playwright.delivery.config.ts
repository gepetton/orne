import { defineConfig } from '@playwright/test'
import auth from './playwright.auth.config'
export default defineConfig({ ...auth, testMatch: 'market-delivery.spec.ts', workers: 1,
  webServer: { ...auth.webServer, command: 'npm run dev -- --port 5184', url: 'http://127.0.0.1:5184', reuseExistingServer: false,
    env: { VITE_API_BASE_URL: 'http://127.0.0.1:5195' } },
})
