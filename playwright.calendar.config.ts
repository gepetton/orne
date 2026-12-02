import { defineConfig } from '@playwright/test'
import auth from './playwright.auth.config'
export default defineConfig({ ...auth, testMatch: 'calendar-api.spec.ts', workers: 1 })
