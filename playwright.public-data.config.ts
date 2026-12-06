import { defineConfig } from '@playwright/test'
import { browserServer } from './tests/browser-server'
export default defineConfig({
  testDir: './tests', testMatch: 'public-data-cdn.spec.ts', timeout: 30000, workers: 1,
  use: { baseURL: 'http://127.0.0.1:5186', browserName: 'chromium', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: browserServer(5186, { VITE_PUBLIC_DATA_BASE_URL: 'https://data.orne.test' }),
})
