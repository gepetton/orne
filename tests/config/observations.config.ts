import { defineConfig } from '@playwright/test'
import auth from './auth.config'
export default defineConfig({ ...auth, testMatch: ['yield-chart.webkit.spec.ts', 'market-api.spec.ts'], workers: 1 })
