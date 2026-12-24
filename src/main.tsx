import './lib/migrate-brand-storage'
import './styles/pretendard-subset.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from './shared/ui/ErrorBoundary'
import App from './App'
import { SiteMaintenanceGate } from './shared/site/SiteMaintenanceGate'
import { PreferencesProvider } from './lib/preferences'
import { ToastProvider } from './shared/ui/Toast'

const root = document.getElementById('root')
if (!root) throw new Error('Missing root element')
// Design previews exist only on the development server; a production build drops this branch and its chunk.
const Preview = import.meta.env.DEV && window.location.pathname === '/preview/reserved-order'
  ? lazy(() => import('./features/preview/ReservedOrderPreview')) : null

createRoot(root).render(
  Preview ? <StrictMode><PreferencesProvider><Suspense fallback={null}><Preview /></Suspense></PreferencesProvider></StrictMode> : <StrictMode><ErrorBoundary homeLink><BrowserRouter><SiteMaintenanceGate><PreferencesProvider><ToastProvider><App /></ToastProvider></PreferencesProvider></SiteMaintenanceGate></BrowserRouter></ErrorBoundary></StrictMode>,
)
