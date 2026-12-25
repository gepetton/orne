// Market identity only, for stocks quoted from Bitget futures. They are view-only and appear only while
// the server lists them, so they stay out of `listedEquities` and of every trading catalog.
export const bitgetEquities = [
  { id: 'doosan-enerbility', symbol: 'DOOSENER', name: { ko: '두산에너빌리티', en: 'Doosan Enerbility' }, category: 'koreanStocks', icon: 'DOOSENER' },
  { id: 'doosan-robotics', symbol: 'DOOSBOT', name: { ko: '두산로보틱스', en: 'Doosan Robotics' }, category: 'koreanStocks', icon: 'DOOSBOT' },
  { id: 'kb-financial', symbol: 'KBFG', name: { ko: 'KB금융', en: 'KB Financial' }, category: 'koreanStocks', icon: 'KBFG' },
  { id: 'lg-energy-solution', symbol: 'LGENERGY', name: { ko: 'LG에너지솔루션', en: 'LG Energy Solution' }, category: 'koreanStocks', icon: 'LGENERGY' },
  { id: 'samsung-biologics', symbol: 'SSBIOLOGICS', name: { ko: '삼성바이오로직스', en: 'Samsung Biologics' }, category: 'koreanStocks', icon: 'SSBIOLOGICS' },
  { id: 'kia', symbol: 'KIA', name: { ko: '기아', en: 'Kia' }, category: 'koreanStocks', icon: 'KIA' },
  { id: 'kakao', symbol: 'KAKAO', name: { ko: '카카오', en: 'Kakao' }, category: 'koreanStocks', icon: 'KAKAO' },
] as const

export type BitgetEquity = typeof bitgetEquities[number]
export const bitgetSource = 'Bitget USDT-M Futures'
export const bitgetSourceUrl = 'https://www.bitget.com/'
export const bitgetEquity = (id: string | undefined): BitgetEquity | undefined => bitgetEquities.find(asset => asset.id === id)
export const isBitgetInstrument = (instrumentId: string | undefined) => !!instrumentId?.startsWith('bitget:')
export const bitgetInstrument = (asset: BitgetEquity) => `bitget:${asset.symbol}USDT`
