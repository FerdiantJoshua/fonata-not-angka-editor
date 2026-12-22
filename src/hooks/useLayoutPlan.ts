import { useEffect, useMemo, useState } from "react"
import { flushSync } from "react-dom"
import type { Score } from "@/src/model"
import { PAGE_PIXEL_SIZES } from "@/src/model"
import { computeLayout, type ViewMode, type LayoutPlan } from "@/src/renderer/layout"
import { applyPrintLayout } from "@/src/renderer/print-layout"
import type { PdfPrefs } from "@/src/io/pdf-prefs"

// beforeprint/afterprint, plus matchMedia("print") for browsers that only fire the media-query event.
function usePrintDetection(): boolean {
  const [isPrinting, setIsPrinting] = useState(false)
  useEffect(() => {
    const mql = window.matchMedia("print")
    // flushSync: the browser snapshots the page as soon as the handler returns.
    const onBefore = () => flushSync(() => setIsPrinting(true))
    const onAfter = () => setIsPrinting(false)
    const onChange = (e: MediaQueryListEvent) => flushSync(() => setIsPrinting(e.matches))
    window.addEventListener("beforeprint", onBefore)
    window.addEventListener("afterprint", onAfter)
    mql.addEventListener?.("change", onChange)
    return () => {
      window.removeEventListener("beforeprint", onBefore)
      window.removeEventListener("afterprint", onAfter)
      mql.removeEventListener?.("change", onChange)
    }
  }, [])
  return isPrinting
}

// Pass 1 lives here, not in ScoreCanvas, so the same plan feeds both the canvas and keyboard
// navigation (row membership for hideWhenEmpty). Printing always paginates, regardless of viewMode.
export function useLayoutPlan(score: Score, viewMode: ViewMode, pdfPrefs: PdfPrefs): { plan: LayoutPlan; isPrinting: boolean; printLayout: PdfPrefs | null } {
  const isPrinting = usePrintDetection()
  const effectiveViewMode: ViewMode = isPrinting ? "page" : viewMode
  const pageWidthPx = PAGE_PIXEL_SIZES[score.displaySettings.pageSize].width

  const layout = useMemo(
    () => computeLayout(score, pageWidthPx, undefined, effectiveViewMode),
    [score, pageWidthPx, effectiveViewMode],
  )
  // The custom print layout exists only while printing: the canvas never shows it.
  const printLayout = isPrinting && pdfPrefs.customLayout ? pdfPrefs : null
  const plan = useMemo(
    () => (printLayout ? applyPrintLayout(layout, score, printLayout) : layout),
    [layout, score, printLayout],
  )
  return { plan, isPrinting, printLayout }
}
