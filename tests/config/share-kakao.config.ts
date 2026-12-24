import { defineConfig } from '@playwright/test'
import base from './share.config'
/** The live channel setting: Kakao and link copy, with Instagram switched off. */
export default defineConfig({ ...base, grep: /@instagram-off/, grepInvert: undefined,
  webServer: { ...base.webServer, env: { ...base.webServer.env, VITE_SHARE_CHANNELS: 'copy,kakao' } },
})
