import './lib/migrate-brand-storage'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { SiteMaintenanceGate } from './shared/site/SiteMaintenanceGate'
import { PreferencesProvider } from './lib/preferences'

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><SiteMaintenanceGate><PreferencesProvider><App /></PreferencesProvider></SiteMaintenanceGate></BrowserRouter></StrictMode>,
)
