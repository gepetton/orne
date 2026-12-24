// Market identity only. Prices, candles and tradable products come from their respective APIs.
export const contractUnitEquities = [
  { id: 'lg-electronics', symbol: 'LGELECTRONICS', name: { ko: 'LG전자', en: 'LG Electronics' }, category: 'koreanStocks', icon: 'LGELECTRONICS' },
  { id: 'hanmi-semiconductor', symbol: 'HANMI', name: { ko: '한미반도체', en: 'Hanmi Semiconductor' }, category: 'koreanStocks', icon: 'HANMI' },
  { id: 'samsung-electro-mechanics', symbol: 'SAMSUNGEM', name: { ko: '삼성전기', en: 'Samsung Electro-Mechanics' }, category: 'koreanStocks', icon: 'SAMSUNGEM' },
  { id: 'soxs', symbol: 'SOXS', name: { ko: 'SOXS', en: 'SOXS' }, category: 'usStocks', icon: 'SOXS' },
] as const

export const listedEquities = [
  ...contractUnitEquities,
  { id: 'spy', symbol: 'SPY', name: { ko: 'SPY ETF', en: 'SPY ETF' }, category: 'usStocks', icon: 'SPY' },
  { id: 'qqq', symbol: 'QQQ', name: { ko: 'QQQ ETF', en: 'QQQ ETF' }, category: 'usStocks', icon: 'QQQ' },
  { id: 'tqqq', symbol: 'TQQQ', name: { ko: 'TQQQ', en: 'TQQQ' }, category: 'usStocks', icon: 'TQQQ' },
  { id: 'sqqq', symbol: 'SQQQ', name: { ko: 'SQQQ', en: 'SQQQ' }, category: 'usStocks', icon: 'SQQQ' },
  { id: 'kodex-200', symbol: 'KODEX200', name: { ko: 'KODEX 200 ETF', en: 'KODEX 200 ETF' }, category: 'koreanStocks', icon: 'KODEX200' },
] as const
