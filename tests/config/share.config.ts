import { defineConfig } from '@playwright/test'
import base from './auth.config'
export default defineConfig({ ...base, testMatch: 'asset-share.spec.ts', grepInvert: /@instagram-off/, workers: 1,
  webServer: { ...base.webServer, env: { ...base.webServer.env, VITE_SHARE_CHANNELS: 'copy,kakao,instagram', VITE_KAKAO_JAVASCRIPT_KEY: 'test_public_javascript_key', VITE_PUBLIC_SITE_URL: 'https://오르네.kr' } },
  use: { ...base.use, permissions: ['clipboard-read', 'clipboard-write'] },
})
