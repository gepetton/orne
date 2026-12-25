import { defineConfig } from '@playwright/test'
import { browserServer } from '../browser-server'
export default defineConfig({
  testDir: '..', outputDir: '../../test-results', testMatch: 'chat.spec.ts', timeout: 30000, workers: 2,
  use: { baseURL: 'http://127.0.0.1:5199', browserName: 'chromium', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: browserServer(5199),
})
