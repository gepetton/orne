import { defineConfig } from '@playwright/test'
import auth from './auth.config'
export default defineConfig({ ...auth, testMatch: 'feature-login-gate.spec.ts', workers: 1 })
