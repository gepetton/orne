// Run from app/ with node tools/render-kakao-covers.mjs after changing market identities.
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const output = 'public/assets/social/market-covers-v1'
const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false } })
const browser = await chromium.launch()
try {
  const { marketPageAssets } = await server.ssrLoadModule('/src/lib/detail-assets.ts')
  const { optionalEquities } = await server.ssrLoadModule('/src/lib/market/optional-equities.ts')
  const { marketBinding } = await server.ssrLoadModule('/src/lib/market/api.ts')
  const page = await browser.newPage({ viewport: { width: 800, height: 440 } })
  const font = await readFile('public/assets/fonts/Geist-Variable.woff2', 'base64')
  const wordmark = await readFile('public/assets/brand/logo-light.svg', 'base64')
  await page.setContent(`<style>
    @font-face {font-family:Geist;src:url(data:font/woff2;base64,${font});font-weight:100 900}
    * {box-sizing:border-box}
    body {margin:0;background:var(--paper);color:#1b252d;font-family:Geist,sans-serif}
    main {height:440px;padding:44px 52px;display:flex;flex-direction:column;justify-content:space-between;isolation:isolate;overflow:hidden;position:relative}
    main::after {content:"";position:absolute;z-index:-1;right:-80px;bottom:-145px;width:150px;height:360px;border:32px solid var(--edge);transform:rotate(32deg)}
    img {width:79px;align-self:flex-end}
    section {max-width:100%} h1,p {margin:0}
    h1 {font-size:106px;font-weight:660;letter-spacing:-.055em;line-height:1.06;width:max-content}
    p {font-size:32px;font-weight:480;letter-spacing:-.025em;line-height:1.3;margin-top:9px}
    </style><main><img src="data:image/svg+xml;base64,${wordmark}"><section><h1></h1><p></p></section></main>`)
  await page.evaluate(async () => { await document.fonts.load('660 106px Geist'); await document.images[0].decode() })
  const colors = {
    koreanStocks: ['#dae6ef', '#b7cfdf'], usStocks: ['#dee6f6', '#bccce8'],
    crypto: ['#dceae3', '#b8d2c4'], commodities: ['#f0e5d6', '#d9c5a9'],
    preIpo: ['#e7e2f0', '#d0c4df'],
  }
  const covers = [...marketPageAssets, ...optionalEquities.filter(asset => asset.venue === 'binance')].filter(asset => marketBinding(asset.id)).map(asset => {
    const ticker = /^\d{6}$/.test(asset.symbol) ? asset.symbol : marketBinding(asset.id).symbol.split('/')[0]
    const domestic = asset.category === 'koreanStocks'
    return { id: asset.id, headline: domestic ? asset.name.en : ticker,
      caption: domestic ? ticker : asset.name.en, colors: colors[asset.category] ?? colors.commodities }
  })
  covers.push({ id: 'market', headline: 'Markets', caption: '', colors: colors.koreanStocks })
  await mkdir(output, { recursive: true })
  for (const cover of covers) {
    await page.evaluate(({ headline, caption, colors }) => {
      document.body.style.setProperty('--paper', colors[0])
      document.body.style.setProperty('--edge', colors[1])
      const heading = document.querySelector('h1')
      heading.textContent = headline
      heading.style.fontSize = ''
      const width = heading.getBoundingClientRect().width
      if (width > 690) heading.style.fontSize = (106 * 690 / width) + 'px'
      const subtitle = document.querySelector('p')
      subtitle.textContent = caption
      subtitle.hidden = !caption || headline.toLowerCase() === caption.toLowerCase()
    }, cover)
    await page.screenshot({ path: `${output}/${cover.id}.png` })
  }
} finally {
  await browser.close()
  await server.close()
}
