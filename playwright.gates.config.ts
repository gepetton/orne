import { defineConfig } from '@playwright/test'
import auth from './playwright.auth.config'
export default defineConfig({ ...auth, testMatch: 'feature-login-gate.spec.ts', workers: 1 })
