import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { PrinciplesPage } from './components/PrinciplesPage'
import { principlesLanguageForPath, usePathname } from './routing'

function Root() {
  const pathname = usePathname()
  const principlesLanguage = principlesLanguageForPath(pathname)
  return principlesLanguage ? <PrinciplesPage language={principlesLanguage} /> : <App />
}

function mountEditor() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  )
}

// Spec §5.4: mount the editor only once index.html skips or dismisses the landing page.
const OPEN_EDITOR_EVENT = 'fonata:open-editor'
const SKIP_LANDING_CLASS = 'skip-landing'

if (document.documentElement.classList.contains(SKIP_LANDING_CLASS)) mountEditor()
else window.addEventListener(OPEN_EDITOR_EVENT, mountEditor, { once: true })
