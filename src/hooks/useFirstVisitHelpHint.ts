import { useEffect } from "react"
import { toast } from "@/hooks/use-toast"

// One-time toast pointing a first-time visitor at the Quick Guide.
// Per-viewer only: blocked storage just means the hint shows again next visit.

const HELP_HINT_LOCALSTORAGE_KEY = "not-angka-help-hint-seen-v1"
const HELP_HINT_DURATION_MS = 8000

export function useFirstVisitHelpHint(): void {
  useEffect(() => {
    try {
      if (localStorage.getItem(HELP_HINT_LOCALSTORAGE_KEY)) return
      localStorage.setItem(HELP_HINT_LOCALSTORAGE_KEY, "1")
    } catch {
      // Storage unavailable: still show the hint.
    }
    toast({
      title: "New to Fonata?",
      description: "Have sheet music in not balok? File → Import MusicXML converts it to not angka. Or click Guide (top right) for a quick tour.",
      duration: HELP_HINT_DURATION_MS,
    })
  }, [])
}
