import { defineConfig } from '@playwright/test'
import { browserServer } from '../../tests/config/browser-server'

// Screens for README.md, drawn from fixtures only.
export default defineConfig({
  testDir: '.',
  testMatch: 'capture.ts',
  workers: 1,
  retries: 0,
  outputDir: '../../test-results/readme-traces',
  use: {
    baseURL: 'http://127.0.0.1:5175',
    browserName: 'chromium',
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  webServer: { ...browserServer(5175), cwd: process.cwd() },
})
