import { defineConfig } from '@playwright/test'
import { browserServer } from '../../tests/config/browser-server'

// A build splits and minifies stylesheets and reads some data from other paths than the
// development server, so screens are captured on both and should match.
const production = process.env.VISUAL_BUILD === 'production'
const server = browserServer(5174)

export default defineConfig({
  testDir: '.',
  testMatch: 'screens.ts',
  workers: 1,
  retries: 0,
  snapshotPathTemplate: `{testDir}/../../test-results/visual-snapshots${production ? '-production' : ''}/{arg}{ext}`,
  outputDir: 'test-results/visual-traces',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    browserName: 'chromium',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    // Rasterize on one CPU path so text, edge antialiasing and gradient dithering
    // do not depend on compositing timing between otherwise identical captures.
    launchOptions: {
      args: [
        '--disable-gpu', '--disable-gpu-rasterization', '--disable-lcd-text', '--disable-font-subpixel-positioning',
        '--force-color-profile=srgb', '--disable-partial-raster', '--num-raster-threads=1',
        '--disable-threaded-animation', '--disable-threaded-scrolling', '--disable-checker-imaging',
      ],
    },
  },
  webServer: production
    ? {
      ...server,
      command: 'npx vite build --mode browser-test --outDir dist-visual && npx vite preview --mode browser-test --outDir dist-visual --host 127.0.0.1 --port 5174 --strictPort',
      timeout: 240_000,
      cwd: process.cwd(),
    }
    : { ...server, cwd: process.cwd() },
})
