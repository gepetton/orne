import { defineConfig } from '@playwright/test'
import { browserServer } from '../../tests/browser-server'

export default defineConfig({
  testDir: '.',
  testMatch: 'screens.ts',
  workers: 1,
  retries: 0,
  snapshotPathTemplate: '{testDir}/../../test-results/visual-snapshots/{arg}{ext}',
  outputDir: 'test-results/visual-traces',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    browserName: 'chromium',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  webServer: { ...browserServer(5174), cwd: process.cwd() },
})
