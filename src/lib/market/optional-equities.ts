// Market identity only, for stocks that are on screen only while the server lists them. They stay out of
// `listedEquities` and of the catalog guests see. Those quoted from Bitget futures are view-only.
export const optionalEquities = [
  { id: 'doosan-enerbility', symbol: 'DOOSENER', venue: 'bitget', name: { ko: '두산에너빌리티', en: 'Doosan Enerbility' }, category: 'koreanStocks', icon: 'DOOSENER' },
  { id: 'doosan-robotics', symbol: 'DOOSBOT', venue: 'bitget', name: { ko: '두산로보틱스', en: 'Doosan Robotics' }, category: 'koreanStocks', icon: 'DOOSBOT' },
  { id: 'kb-financial', symbol: 'KBFG', venue: 'bitget', name: { ko: 'KB금융', en: 'KB Financial' }, category: 'koreanStocks', icon: 'KBFG' },
  { id: 'lg-energy-solution', symbol: 'LGENERGY', venue: 'bitget', name: { ko: 'LG에너지솔루션', en: 'LG Energy Solution' }, category: 'koreanStocks', icon: 'LGENERGY' },
  { id: 'samsung-biologics', symbol: 'SSBIOLOGICS', venue: 'bitget', name: { ko: '삼성바이오로직스', en: 'Samsung Biologics' }, category: 'koreanStocks', icon: 'SSBIOLOGICS' },
  { id: 'kia', symbol: 'KIA', venue: 'bitget', name: { ko: '기아', en: 'Kia' }, category: 'koreanStocks', icon: 'KIA' },
  { id: 'kakao', symbol: 'KAKAO', venue: 'bitget', name: { ko: '카카오', en: 'Kakao' }, category: 'koreanStocks', icon: 'KAKAO' },
  { id: 'micron', symbol: 'MU', venue: 'binance', name: { ko: '마이크론', en: 'Micron' }, category: 'usStocks', icon: 'MU' },
  { id: 'sandisk', symbol: 'SNDK', venue: 'binance', name: { ko: '샌디스크', en: 'Sandisk' }, category: 'usStocks', icon: 'SNDK' },
  { id: 'intel', symbol: 'INTC', venue: 'binance', name: { ko: '인텔', en: 'Intel' }, category: 'usStocks', icon: 'INTC' },
  { id: 'kioxia', symbol: 'KIOXIA', venue: 'bitget', name: { ko: '키옥시아', en: 'Kioxia' }, category: 'usStocks', icon: 'KIOXIA' },
] as const

export type OptionalEquity = typeof optionalEquities[number]
export const optionalEquity = (id: string | undefined): OptionalEquity | undefined => optionalEquities.find(asset => asset.id === id)
export const optionalInstrument = (asset: OptionalEquity) => `${asset.venue}:${asset.symbol}USDT`
export const isDomesticEquity = (asset: OptionalEquity) => asset.category === 'koreanStocks'
