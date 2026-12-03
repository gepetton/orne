import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  fullyParallel: true,
  workers: 3,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5174', locale: 'en-US', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'chromium',
      // These specs run under their own configurations with the matching API, auth and server settings.
      testIgnore: [
        'admin-api.spec.ts', 'admin-finance.spec.ts',
        'arena-api.spec.ts', 'arena-trading.spec.ts', 'arena-fx.spec.ts', 'arena-futures.spec.ts', 'arena-exits.spec.ts',
        'asset-share.spec.ts', 'auth.spec.ts', 'calendar-api.spec.ts', 'feature-login-gate.spec.ts',
        'maintenance.spec.ts', 'market-api.spec.ts', 'market-delivery.spec.ts', 'personal-api.spec.ts',
      ],
      use: { browserName: 'chromium' },
    },
    { name: 'webkit', use: { browserName: 'webkit' }, testMatch: /webkit\.spec\.ts/ },
  ],
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:5174', reuseExistingServer: !process.env.CI },
})
