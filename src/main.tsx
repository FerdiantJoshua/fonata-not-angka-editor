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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
