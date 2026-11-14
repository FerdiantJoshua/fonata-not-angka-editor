import { useEffect, useRef } from "react"

const FALLBACK_TITLE = "Fonata"

// Browsers suggest the PDF filename from document.title: swap in the score title while printing,
// restore after. Only the first beforeprint saves — a second one before afterprint would
// otherwise save the score title as the "original".
export function createPrintTitleHandlers(doc: { title: string }, getScoreTitle: () => string) {
  let savedTitle: string | null = null
  return {
    onBeforePrint: () => {
      if (savedTitle === null) savedTitle = doc.title
      doc.title = getScoreTitle().trim() || FALLBACK_TITLE
    },
    onAfterPrint: () => {
      if (savedTitle === null) return
      doc.title = savedTitle
      savedTitle = null
    },
  }
}

export function usePrintDocumentTitle(scoreTitle: string): void {
  // Ref: avoids re-attaching listeners on every title keystroke.
  const scoreTitleRef = useRef(scoreTitle)
  scoreTitleRef.current = scoreTitle

  useEffect(() => {
    const { onBeforePrint, onAfterPrint } = createPrintTitleHandlers(document, () => scoreTitleRef.current)
    window.addEventListener("beforeprint", onBeforePrint)
    window.addEventListener("afterprint", onAfterPrint)
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint)
      window.removeEventListener("afterprint", onAfterPrint)
    }
  }, [])
}
