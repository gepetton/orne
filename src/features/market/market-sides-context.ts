import { createContext, useContext } from 'react'

/** What stands beside the page now. `filings`: whether the frame around the page opens the filing the address names. */
export const MarketSidesContext = createContext({ news: false, chat: false, filings: false })
export const useMarketSides = () => useContext(MarketSidesContext)
