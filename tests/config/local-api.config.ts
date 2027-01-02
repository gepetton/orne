import { defineConfig } from '@playwright/test'
// The dev server's API proxy in Node; no browser takes part.
export default defineConfig({ testDir: '..', outputDir: '../../test-results', testMatch: 'local-api.spec.ts', timeout: 30_000, workers: 1 })
