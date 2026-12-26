import { defineConfig } from '@playwright/test'
// Reads the files of a build; no server or browser takes part.
export default defineConfig({ testDir: '..', outputDir: '../../test-results', testMatch: 'page-html.spec.ts', timeout: 120_000, workers: 1 })
