import { marketPageAssets, type MarketAssetIdentity } from '../detail-assets'
import { isSummaryOnlyMarket } from '../market/api'
import { optionalEquities } from '../market/optional-equities'
import { priceSourcesTitle } from '../policy-content'
import { arenaPath, arenaTradePath, marketIdOf, marketPath, movedPath } from './page-paths'

// Every page title and search description. The build writes them into the first HTML of the public
// pages (tools/page-html.ts) and the app applies the same ones as the visitor moves between pages.
export const siteOrigin = 'https://xn--950bq1nn2k.kr'
export const siteName = '오르네'
export const siteImage = `${siteOrigin}/assets/brand/on-family/orne_app_light_1024.png`

const homeTitle = '24시간 주식 시세 - 삼성전자·하이닉스 야간·주말 실시간 | 오르네'
const homeDescription = '장이 끝난 밤과 주말에도 삼성전자, SK하이닉스, 엔비디아, 테슬라의 24시간 추정가와 차트, 공시를 확인하세요. 한국거래소 시세가 아닌 참고용 추정가입니다.'
const defaultDescription = '오르네 — 주요 종목·원자재·가상자산의 참고가격과 차트를 보고, 모의매매와 월간 대회 Arena로 투자 판단을 연습하세요.'

type AssetText = { title: (name: string) => string; description: (name: string) => string }
const stockDescription = (name: string) => `장이 끝난 밤과 주말에도 ${name}의 24시간 추정가와 차트를 확인하세요. 해외 파생상품 거래소의 호가로 계산한 참고용 추정가입니다.`
const domesticText: AssetText = { title: name => `${name} 24시간 시세, 야간·주말 실시간 차트`, description: stockDescription }
const overseasText: AssetText = { title: name => `${name} 24시간 시세, 주말 실시간 차트`, description: stockDescription }
const etfText: AssetText = { title: name => `${name} 실시간 시세, 24시간 차트`, description: stockDescription }
const preIpoText: AssetText = {
  title: name => `${name} 주식 가격, 상장 전 24시간 추정가`,
  description: name => `상장 전인 ${name}의 24시간 추정가와 차트를 확인하세요. 해외 파생상품 거래소의 호가로 계산한 참고용 추정가입니다.`,
}
const otherText: AssetText = {
  title: name => `${name} 실시간 시세, 24시간 차트`,
  description: name => `${name}의 실시간 추정가와 24시간 차트를 확인하세요. 해외 파생상품 거래소의 호가로 계산한 참고용 추정가입니다.`,
}
const etfSymbols = new Set(['SOXL', 'KORU', 'SOXS', 'SPY', 'QQQ', 'TQQQ', 'SQQQ', 'KODEX200'])
const searchNames: Record<string, string> = { KORU: 'KORU(코루)' }

type NamedAsset = Pick<MarketAssetIdentity, 'id' | 'symbol' | 'name' | 'category'>
function assetText({ symbol, category }: NamedAsset): AssetText {
  if (etfSymbols.has(symbol)) return etfText
  switch (category) {
    case 'koreanStocks': return domesticText
    case 'usStocks': return overseasText
    case 'preIpo': return preIpoText
    default: return otherText
  }
}

const publicTitles: Record<string, string> = {
  '/about': '오르네 소개',
  '/privacy': '개인정보 처리방침', '/privacy-collection': '개인정보 수집·이용 동의', '/terms': '이용약관', '/disclaimer': '투자 유의 안내',
  '/data-sources': priceSourcesTitle,
}
const privateTitles: Record<string, string> = {
  '/calendar': '경제 캘린더',
  '/practice': '모의매매', [arenaPath]: 'Arena', [arenaTradePath]: 'Arena 거래',
  '/me': '내 활동', '/me/overview': '내 정보', '/me/account': '계정 관리', '/friends': '친구', '/login': '로그인', '/auth/callback': '로그인', '/signup': '회원가입',
  '/settings': '설정',
  '/admin': '관리자', '/admin/members': '관리자 - 회원',
  '/admin/catalog': '관리자 - 종목·지표', '/admin/sources': '관리자 - 데이터 원천',
  '/admin/competitions': '관리자 - 월간 대회', '/admin/bots': '관리자 - 봇',
  '/admin/activity': '관리자 - 변경 이력', '/admin/usage': '관리자 - 호출량·한도',
}

export type PageMeta = {
  title: string
  description: string
  /** The one address of the page, or null for a page that stays out of search results. */
  canonical: string | null
}
const withSite = (title: string) => `${title} | ${siteName}`

// The American stocks among the optional ones are built with their own first HTML, so a search engine may keep them.
const searchedEquities = optionalEquities.filter(asset => asset.venue === 'binance')

/** `servedEquities`: the optional stocks the server lists, or undefined while that is not known. */
export function pageMeta(pathname: string, servedEquities?: readonly NamedAsset[]): PageMeta {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/' || path === '/markets') return { title: homeTitle, description: homeDescription, canonical: `${siteOrigin}/` }
  const canonical = siteOrigin + path
  const id = movedPath(path) ? undefined : marketIdOf(path)
  const listed = marketPageAssets.find(item => item.id === id && !isSummaryOnlyMarket(item.id))
  const searched = searchedEquities.some(item => item.id === id)
  const asset = listed ?? (servedEquities ?? searchedEquities).find(item => item.id === id)
  if (asset) {
    const text = assetText(asset), name = searchNames[asset.symbol] ?? asset.name.ko
    return {
      title: withSite(text.title(name)),
      description: text.description(name),
      // The other stocks shown only while the server lists them cannot be promised to a search engine.
      canonical: listed || searched ? canonical : null,
    }
  }
  const publicTitle = publicTitles[path]
  if (publicTitle) return { title: path === '/about' ? publicTitle : withSite(publicTitle), description: defaultDescription, canonical }
  const privateTitle = path.startsWith('/calendar/') ? '경제 일정' : privateTitles[path]
  return { title: privateTitle ? withSite(privateTitle) : siteName, description: defaultDescription, canonical: null }
}

const assetPaths = [...marketPageAssets.filter(asset => !isSummaryOnlyMarket(asset.id)), ...searchedEquities].map(asset => marketPath(asset.id))
/** Pages the build writes with their own first HTML. */
export const builtPaths = ['/', '/markets', ...Object.keys(publicTitles), ...assetPaths]
export const sitemapPaths = ['/', '/about', '/data-sources', ...assetPaths]

type HeadTag = { tag: 'meta' | 'link'; key: string; attributes: Record<string, string> }
export function headTags({ title, description, canonical }: PageMeta): HeadTag[] {
  const named = (name: string, content: string): HeadTag => ({ tag: 'meta', key: `name="${name}"`, attributes: { name, content } })
  const property = (name: string, content: string): HeadTag => ({ tag: 'meta', key: `property="${name}"`, attributes: { property: name, content } })
  return [
    named('description', description),
    ...canonical ? [
      { tag: 'link', key: 'rel="canonical"', attributes: { rel: 'canonical', href: canonical } } as const,
      property('og:url', canonical),
    ] : [named('robots', 'noindex, nofollow')],
    property('og:type', 'website'), property('og:site_name', siteName), property('og:locale', 'ko_KR'),
    property('og:title', title), property('og:description', description), property('og:image', siteImage),
    named('twitter:card', 'summary'), named('twitter:title', title), named('twitter:description', description), named('twitter:image', siteImage),
  ]
}

export function applyPageMeta(meta: PageMeta) {
  document.title = meta.title
  const tags = headTags(meta)
  for (const { tag, key, attributes } of tags) {
    const element = document.head.querySelector(`${tag}[${key}]`) ?? document.head.appendChild(document.createElement(tag))
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  }
  for (const key of ['link[rel="canonical"]', 'meta[property="og:url"]', 'meta[name="robots"]']) {
    if (!tags.some(tag => `${tag.tag}[${tag.key}]` === key)) document.head.querySelector(key)?.remove()
  }
}
