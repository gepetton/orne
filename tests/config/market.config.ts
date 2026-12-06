import { defineConfig } from '@playwright/test'
import auth from './auth.config'
export default defineConfig({ ...auth, testMatch: 'market-api.spec.ts', workers: 1 })
