import { useEffect } from "react"
import { SCROLL_ANCHOR_SELECTOR } from "@/src/renderer/cursor-renderer"

// Keeps the cursor on screen. After it moves, the canvas scrolls the smallest distance that
// shows the whole cursor mark plus a margin, per axis. Already visible = no scroll.

const SCROLL_MARGIN_PX = 16
const CANVAS_CONTAINER_SELECTOR = ".score-canvas-container"

// Smallest scroll on one axis that puts [start, end] inside [viewStart, viewEnd], `margin` clear
// on both sides. A mark bigger than the view aligns its start instead.
export function minimalScrollDelta(start: number, end: number, viewStart: number, viewEnd: number, margin: number): number {
  const wantStart = viewStart + margin
  const wantEnd = viewEnd - margin
  if (end - start > wantEnd - wantStart) return start - wantStart
  if (start < wantStart) return start - wantStart
  if (end > wantEnd) return end - wantEnd
  return 0
}

export function useScrollCursorIntoView(triggers: unknown[]): void {
  useEffect(() => {
    const container = document.querySelector<HTMLElement>(CANVAS_CONTAINER_SELECTOR)
    if (!container) return
    const anchors = Array.from(container.querySelectorAll(SCROLL_ANCHOR_SELECTOR))
    if (anchors.length === 0) return

    // Union of every anchor (a lyric caret and its note cursor, say).
    let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity
    for (const anchor of anchors) {
      const rect = anchor.getBoundingClientRect()
      top = Math.min(top, rect.top)
      bottom = Math.max(bottom, rect.bottom)
      left = Math.min(left, rect.left)
      right = Math.max(right, rect.right)
    }

    // clientWidth/Height exclude the scrollbars, so a mark under a scrollbar counts as hidden.
    const view = container.getBoundingClientRect()
    const deltaY = minimalScrollDelta(top, bottom, view.top, view.top + container.clientHeight, SCROLL_MARGIN_PX)
    const deltaX = minimalScrollDelta(left, right, view.left, view.left + container.clientWidth, SCROLL_MARGIN_PX)
    if (deltaX !== 0 || deltaY !== 0) container.scrollBy({ left: deltaX, top: deltaY })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, triggers)
}
