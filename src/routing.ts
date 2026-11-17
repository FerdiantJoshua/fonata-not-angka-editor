import { useEffect, useState } from "react"
import principles from "./content/principles.json"

export type PrinciplesLanguage = keyof typeof principles

const NAVIGATE_EVENT = "fonata:navigate"

/** Normalises "/en/about" and "/en/about/" to one form so both match. */
function withTrailingSlash(path: string): string {
  return path.endsWith("/") ? path : `${path}/`
}

/** Which principles page (if any) a pathname points at. */
export function principlesLanguageForPath(pathname: string): PrinciplesLanguage | null {
  const normalised = withTrailingSlash(pathname)
  for (const language of Object.keys(principles) as PrinciplesLanguage[]) {
    if (principles[language].path === normalised) return language
  }
  return null
}

/** The principles page that matches the browser's language. */
export function preferredPrinciplesLanguage(): PrinciplesLanguage {
  const browserLanguage = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en"
  return browserLanguage.startsWith("id") ? "id" : "en"
}

/** In-app navigation without a page load. */
export function navigate(path: string): void {
  if (withTrailingSlash(window.location.pathname) === withTrailingSlash(path)) return
  window.history.pushState({}, "", path)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** Click handler for an <a href>: plain left-click navigates in-app, modified clicks keep the browser default. */
export function handleLinkClick(event: React.MouseEvent<HTMLAnchorElement>, path: string): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(path)
}

export function usePathname(): string {
  const [pathname, setPathname] = useState(() => window.location.pathname)
  useEffect(() => {
    const sync = () => setPathname(window.location.pathname)
    window.addEventListener("popstate", sync)
    window.addEventListener(NAVIGATE_EVENT, sync)
    return () => {
      window.removeEventListener("popstate", sync)
      window.removeEventListener(NAVIGATE_EVENT, sync)
    }
  }, [])
  return pathname
}
