import { defineConfig } from '@playwright/test'
import auth from './playwright.auth.config'
export default defineConfig({ ...auth, testMatch: 'market-api.spec.ts', workers: 1 })
