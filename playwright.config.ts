import { defineConfig } from '@playwright/test'
import { browserServer } from './tests/browser-server'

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
        'admin-api.spec.ts', 'admin-monthly.spec.ts', 'admin-chat.spec.ts',
        'arena-api.spec.ts', 'arena-trading.spec.ts', 'arena-fx.spec.ts', 'arena-spot-only.spec.ts',
        'asset-share.spec.ts', 'auth.spec.ts', 'calendar-api.spec.ts', 'feature-login-gate.spec.ts',
        'maintenance.spec.ts', 'site-features.spec.ts', 'market-api.spec.ts', 'market-delivery.spec.ts', 'personal-api.spec.ts', 'public-data-cdn.spec.ts',
        'stream-measure.spec.ts', 'order-notice.spec.ts', 'reserved-orders.spec.ts', 'server-fields.spec.ts', 'live-prices.spec.ts', 'domestic-reference.spec.ts', 'bitget-equities.spec.ts', 'chat.spec.ts', 'page-html.spec.ts', 'local-api.spec.ts',
      ],
      use: { browserName: 'chromium' },
    },
    { name: 'webkit', use: { browserName: 'webkit' }, testMatch: /webkit\.spec\.ts/ },
  ],
  webServer: browserServer(5174),
})
