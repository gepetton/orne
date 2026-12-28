import './lib/migrate-brand-storage'
import './styles/pretendard-subset.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from './shared/ui/ErrorBoundary'
import App from './App'
import { SiteMaintenanceGate } from './shared/site/SiteMaintenanceGate'
import { VisitCount } from './shared/site/VisitCount'
import { PreferencesProvider } from './lib/preferences'
import { ToastProvider } from './shared/ui/Toast'

const root = document.getElementById('root')
if (!root) throw new Error('Missing root element')

createRoot(root).render(
  <StrictMode><ErrorBoundary homeLink><BrowserRouter><SiteMaintenanceGate><VisitCount /><PreferencesProvider><ToastProvider><App /></ToastProvider></PreferencesProvider></SiteMaintenanceGate></BrowserRouter></ErrorBoundary></StrictMode>,
)
