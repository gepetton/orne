import { defineConfig } from '@playwright/test'
import { browserServer } from '../browser-server'
export default defineConfig({
  testDir: '..', outputDir: '../../test-results', testMatch: 'auth.spec.ts', timeout: 30000, workers: 2,
  use: { baseURL: 'http://127.0.0.1:5184', browserName: 'chromium', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: browserServer(5184, {
    VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED: process.env.VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED === 'true' ? 'true' : 'false',
    VITE_SIGNUP_FRESH_ACCOUNT_AFTER_WITHDRAWAL: process.env.VITE_SIGNUP_FRESH_ACCOUNT_AFTER_WITHDRAWAL === 'true' ? 'true' : 'false',
  }),
})
