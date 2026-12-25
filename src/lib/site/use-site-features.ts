import { createContext, useContext } from 'react'
import { allFeaturesOpen, type SiteFeatures } from './site-features'

// Filled by SiteMaintenanceGate from /site-status.json. Without the gate (local development) every
// area is open, and the API still refuses whatever the operator closed. `ready` stays false on a
// maintenance bypass path (login, admin) until the first status read completes.
// `chat` is the first answer about the chat, so the market is laid out once.
export type SiteAreas = { features: SiteFeatures; ready: boolean; chat?: boolean }
export const SiteFeaturesContext = createContext<SiteAreas>({ features: allFeaturesOpen, ready: true })
export const useSiteAreas = () => useContext(SiteFeaturesContext)
export const useSiteFeatures = () => useContext(SiteFeaturesContext).features
