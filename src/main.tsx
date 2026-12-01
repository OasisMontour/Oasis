import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import '@fontsource-variable/source-sans-3/wght.css'
import './index.css'
import App from './App.tsx'
import { startPrefs } from './lib/prefs'
import { applyLang } from './i18n'

// Theme and reading options (text size, contrast, motion) apply from the first paint.
startPrefs()
// Spanish / Russian / English from the device or the Settings choice (src/i18n).
applyLang()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
