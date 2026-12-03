import { useEffect } from "react"

// Spec §5.4: set on editor mount, so every way into the editor counts.
// index.html's gate script reads the same key.
const LANDING_SEEN_LOCALSTORAGE_KEY = "not-angka-landing-seen-v1"

// The about pages link here via /#editor. Drop the hash once the editor is open.
const OPEN_EDITOR_HASH = "#editor"

export function useLandingSeenFlag(): void {
  useEffect(() => {
    try {
      localStorage.setItem(LANDING_SEEN_LOCALSTORAGE_KEY, "1")
    } catch {
      // Storage blocked: the landing page shows again next visit.
    }
    if (window.location.hash === OPEN_EDITOR_HASH) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
    }
  }, [])
}
