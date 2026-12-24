import { publicSite, shareTime, type ShareSnapshot } from './asset-share'
import { kakaoCardWidth, kakaoCardHeight } from './kakao-card'
import { shareChannels } from './share-channels'

type KakaoSDK = {
  init: (key: string) => void
  isInitialized: () => boolean
  Share: {
    sendDefault: (data: Record<string, unknown>) => void
    uploadImage: (data: { file: FileList }) => Promise<{ infos: { original: { url: string } } }>
  }
}
declare global { interface Window { Kakao?: KakaoSDK } }
export const kakaoConfigured = !!import.meta.env.VITE_KAKAO_JAVASCRIPT_KEY?.trim()
const coverFolder = '/assets/social/market-covers-v1'
const marketCovers = new Set(Object.keys(import.meta.glob('/public/assets/social/market-covers-v1/*.png'))
  .map(path => path.slice('/public'.length)))
let loading: Promise<KakaoSDK> | undefined
export function loadKakao(): Promise<KakaoSDK> {
  if (!kakaoConfigured || !shareChannels.kakao) return Promise.reject(new Error('카카오 공유 설정을 준비 중입니다. 링크 복사를 이용해 주세요.'))
  if (loading) return loading
  loading = new Promise<KakaoSDK>((resolve, reject) => {
    const ready = () => {
      try {
        if (!window.Kakao) throw new Error('SDK unavailable')
        if (!window.Kakao.isInitialized()) window.Kakao.init(import.meta.env.VITE_KAKAO_JAVASCRIPT_KEY.trim())
        resolve(window.Kakao)
      } catch { loading = undefined; reject(new Error('카카오 공유를 불러오지 못했습니다. 다시 시도해 주세요.')) }
    }
    if (window.Kakao) { ready(); return }
    const script = document.createElement('script')
    script.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js'
    script.integrity = 'sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj'
    script.crossOrigin = 'anonymous'; script.async = true
    const fail = () => { clearTimeout(timer); script.remove(); loading = undefined; reject(new Error('카카오 공유를 불러오지 못했습니다. 다시 시도해 주세요.')) }
    const timer = setTimeout(fail, 10000)
    script.onload = () => { clearTimeout(timer); ready() }; script.onerror = fail
    document.head.append(script)
  })
  return loading
}
export async function uploadKakaoCard(file: File) {
  const sdk = await loadKakao()
  const transfer = new DataTransfer()
  transfer.items.add(file)
  const result = await sdk.Share.uploadImage({ file: transfer.files })
  const image = new URL(result.infos.original.url)
  if (image.protocol === 'http:' && image.hostname.endsWith('.kakaocdn.net')) image.protocol = 'https:'
  if (image.protocol !== 'https:') throw new Error('공유 이미지 주소를 확인하지 못했습니다.')
  return image.href
}

type MarketSnapshot = Exclude<ShareSnapshot, { kind: 'performance' }>
type PerformanceSnapshot = Extract<ShareSnapshot, { kind: 'performance' }>

export function hasQuoteCard(snapshot: MarketSnapshot): snapshot is Extract<ShareSnapshot, { kind: 'asset' }> & { hasPrice: true } {
  return snapshot.kind === 'asset' && snapshot.hasPrice
}

function marketShareTitle(snapshot: MarketSnapshot) {
  if (!hasQuoteCard(snapshot)) return `${snapshot.name} 종목 정보`
  // The title is the name alone; the price goes on the description line below it. The card image carries the time.
  return snapshot.name
}

export async function readMarketCover(id: string) {
  const cover = `${coverFolder}/${id}.png`
  const response = await fetch(marketCovers.has(cover) ? cover : `${coverFolder}/market.png`, { signal: AbortSignal.timeout(10000) })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/png') {
    throw new Error('종목 표지 이미지를 불러오지 못했습니다.')
  }
  return new File([await response.blob()], 'orne-market-cover.png', { type: 'image/png' })
}

export function sendKakao(snapshot: PerformanceSnapshot): void
export function sendKakao(snapshot: MarketSnapshot, uploadedImage: string): void
export function sendKakao(snapshot: ShareSnapshot, uploadedImage?: string) {
  if (!window.Kakao?.isInitialized()) throw new Error('카카오 공유를 준비 중입니다. 잠시 후 다시 눌러 주세요.')
  const link = { mobileWebUrl: snapshot.url, webUrl: snapshot.url }
  const content = snapshot.kind === 'performance' ? {
    title: `${snapshot.label} ${snapshot.value}`,
    description: `평가 시각 · ${shareTime(snapshot.evaluatedAt)}`,
    imageUrl: new URL('/assets/brand/on-family/orne_app_light_512.png', publicSite).href,
  } : {
    title: marketShareTitle(snapshot),
    // KakaoTalk shows one line under the title, so the price keeps only its percent change; the card carries the amount.
    ...(hasQuoteCard(snapshot) ? { description: snapshot.percent ? `${snapshot.price}\u00a0(${snapshot.percent})` : snapshot.price } : {}),
    imageUrl: uploadedImage,
    imageWidth: hasQuoteCard(snapshot) ? kakaoCardWidth : 800,
    imageHeight: hasQuoteCard(snapshot) ? kakaoCardHeight : 440,
  }
  window.Kakao.Share.sendDefault({ objectType: 'feed', content: { ...content, link },
    buttons: [{ title: '오르네에서 보기', link }] })
}
