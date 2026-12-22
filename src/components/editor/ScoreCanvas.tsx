import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import type { Score, ScoreDisplaySettings } from "@/src/model"
import { assertTickAlignment, type ViewMode, type LayoutPlan } from "@/src/renderer/layout"
import { renderNotes } from "@/src/renderer/note-renderer"
import { renderOverlines } from "@/src/renderer/overline-renderer"
import { renderArticulations } from "@/src/renderer/articulation-renderer"
import { renderBarlines } from "@/src/renderer/barline-renderer"
import { renderHeader, renderFooter, renderRunningHead, renderKeyChangeLabels, renderPartLabels } from "@/src/renderer/header-renderer"
import { renderCursor } from "@/src/renderer/cursor-renderer"
import { renderSlurs } from "@/src/renderer/slur-renderer"
import { renderVoltas } from "@/src/renderer/volta-renderer"
import { renderLyrics, renderVerseNumbers } from "@/src/renderer/lyric-renderer"
import { renderAnnotations } from "@/src/renderer/annotation-renderer"
import { renderChords } from "@/src/renderer/chord-renderer"
import { hitTest, parseDataHit, resolveAnnotationDropTarget, DATA_HIT_ATTR, type HitRegion } from "@/src/renderer/hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"
import type { PdfPrefs } from "@/src/io/pdf-prefs"

export interface ScoreCanvasProps {
  score: Score
  plan: LayoutPlan   // computed by useLayoutPlan in App — the canvas never runs Pass 1 itself
  isPrinting: boolean   // printing forces page view and 1:1 zoom
  printLayout?: PdfPrefs | null   // set only while printing with Custom layout on
  displaySettings: ScoreDisplaySettings
  zoom: number
  viewMode: ViewMode
  selectedNoteId: string | null
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection" | "activeLyricLine" | "lyricDraft" | "selectedAnnotationId" | "annotationBand" | "activePart" | "selectedSlurId" | "selectedVoltaId" | "cursorVoiceLine" | "chordTickOffset" | "chordDraft" | "chordSelectionAnchor">
  onHit: (region: HitRegion, gesture: { kind: "click" | "dblclick" | "contextmenu"; shiftKey: boolean }) => void
  onAnnotationReanchor?: (annotationId: string, target: { partId: string | null; measureIndex: number; noteId: string | null }) => void
}

const DRAG_THRESHOLD = 4  // px — pointer movement before a pointerdown on an annotation becomes a drag

// Trims each printed page's wrapper height so Firefox never sees it as taller than the
// physical sheet (its print fragmentation has zero overflow tolerance, unlike Chrome).
// 1px wasn't enough — bumped to 4px. Still invisible against normal margins (10mm+).
const PRINT_HEIGHT_GUARD_PX = 4

function pageIndexForY(plan: LayoutPlan, y: number): number {
  const page = plan.pages.find((p) => y >= p.y && y < p.y + p.height)
  return page ? page.pageIndex : plan.pages.length - 1
}

interface AnnotationDragState {
  annotationId: string
  text: string
  startClientX: number
  startClientY: number
  dragging: boolean
  curX: number  // SVG user-space coords, for the ghost overlay
  curY: number
}

export function ScoreCanvas({
  score,
  plan,
  isPrinting,
  printLayout,
  zoom,
  viewMode,
  editorState,
  onHit,
  onAnnotationReanchor,
}: ScoreCanvasProps) {
  // One <svg> ref per page — a single stored ref would resolve to whichever page mounted last.
  const pageSvgRefs = useRef<(SVGSVGElement | null)[]>([])
  const [dragState, setDragState] = useState<AnnotationDragState | null>(null)
  // `setPointerCapture` (called on every annotation pointerdown, not just drags — see
  // handlePointerDown) can redirect the browser's native "click" event target to the
  // capturing element (the <svg> root) instead of the original annotation glyph, which
  // makes closest("[data-hit]") miss and fall through to the imprecise geometric
  // hitTest() fallback. handlePointerUp dispatches the click itself in that case and
  // sets this flag so the native click that still follows doesn't double-dispatch (or
  // worse, override the just-applied selection with a stale geometric guess).
  const suppressNextClickRef = useRef(false)

  // Printing always paginates and renders at 1:1 — page math is in physical px (96dpi),
  // an on-screen zoom would double-count against the browser's own print scaling.
  const effectiveViewMode: ViewMode = isPrinting ? "page" : viewMode
  const effectiveZoom = isPrinting ? 1 : zoom


  const { elements: noteElements, measureData } = useMemo(
    () => renderNotes(plan, score),
    [plan, score],
  )

  const { elements: overlineElements, articulationAnchors } = useMemo(
    () => renderOverlines(measureData, plan.pages.length),
    [measureData, plan.pages.length],
  )

  const articulationElements = useMemo(
    () => renderArticulations(plan, score, articulationAnchors),
    [plan, score, articulationAnchors],
  )

  const barlineElements = useMemo(
    () => renderBarlines(plan, score),
    [plan, score],
  )

  const headerElements = useMemo(
    () => renderHeader(score, plan, printLayout?.keyTempoOneLine),
    [score, plan, printLayout],
  )

  const footerElementsByPage = useMemo(
    () => plan.pages.map((_, p) => renderFooter(score, plan, p)),
    [score, plan],
  )

  const runningHeadElementsByPage = useMemo(
    () => plan.pages.map((_, p) => (p === 0 ? [] : renderRunningHead(score, plan, p))),
    [score, plan],
  )

  const keyChangeElements = useMemo(
    () => renderKeyChangeLabels(plan, score),
    [plan, score],
  )

  const partLabelElements = useMemo(
    () => (printLayout?.hidePartLabels ? [] : renderPartLabels(plan, score)),
    [plan, score, printLayout],
  )

  const verseNumberElements = useMemo(
    () => (printLayout?.verseNumbers ? renderVerseNumbers(plan, score) : []),
    [plan, score, printLayout],
  )

  const cursorElements = useMemo(
    () => renderCursor(plan, score, editorState),
    [plan, score, editorState],
  )

  const slurElements = useMemo(
    () => renderSlurs(plan, score, editorState),
    [plan, score, editorState.selectedSlurId],
  )

  const voltaElements = useMemo(
    () => renderVoltas(plan, score, editorState),
    [plan, score, editorState.selectedVoltaId],
  )

  const lyricElements = useMemo(
    () => renderLyrics(plan, score, editorState),
    [plan, score, editorState.mode, editorState.cursorPosition, editorState.activeLyricLine, editorState.lyricDraft, editorState.selection],
  )

  const annotationElements = useMemo(
    () => renderAnnotations(plan, score, editorState, !!printLayout),
    [plan, score, printLayout, editorState.mode, editorState.cursorPosition, editorState.selectedAnnotationId, editorState.annotationBand],
  )

  const chordElements = useMemo(
    () => renderChords(plan, score, editorState),
    [plan, score, editorState.mode, editorState.cursorPosition, editorState.chordTickOffset, editorState.chordDraft, editorState.chordSelectionAnchor],
  )

  // Dev-mode tick alignment smoke test
  useEffect(() => {
    if (import.meta.env.DEV) {
      try {
        assertTickAlignment(plan)
      } catch (e) {
        console.warn("[ScoreCanvas] assertTickAlignment:", e)
      }
    }
  }, [plan])

  // Converts a pointer event's client coordinates to a HitRegion:
  // data-hit overlay attribute first, geometric hitTest() fallback. Uses e.currentTarget
  // (the <svg> the event fired on), never a single stored ref — that would resolve to
  // whichever page mounted last.
  function resolveEventRegion(e: React.MouseEvent<SVGSVGElement>): HitRegion | null {
    const target = e.target as Element
    const hitEl = typeof target.closest === "function" ? target.closest(`[${DATA_HIT_ATTR}]`) : null
    if (hitEl) {
      const value = hitEl.getAttribute(DATA_HIT_ATTR)
      const region = value ? parseDataHit(value) : null
      if (region) return region
    }
    const svg = e.currentTarget
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const svgP = pt.matrixTransform(ctm.inverse())
    return hitTest(svgP.x, svgP.y, plan, score)
  }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false
      return
    }
    const region = resolveEventRegion(e)
    if (region) onHit(region, { kind: "click", shiftKey: e.shiftKey })
  }
  function handleDoubleClick(e: React.MouseEvent<SVGSVGElement>) {
    const region = resolveEventRegion(e)
    if (region) onHit(region, { kind: "dblclick", shiftKey: e.shiftKey })
  }
  function handleContextMenu(e: React.MouseEvent<SVGSVGElement>) {
    const region = resolveEventRegion(e)
    if (region) onHit(region, { kind: "contextmenu", shiftKey: e.shiftKey })
  }

  // Resolves the page by clientY (nearest page if the pointer is outside every page).
  // Drag-time conversion must go through this, not e.currentTarget — pointer capture pins
  // that to the page the drag started on, not the page under the pointer.
  function clientToScore(clientX: number, clientY: number): { x: number; y: number } | null {
    const refs = pageSvgRefs.current
    let target: SVGSVGElement | null = null
    let bestDist = Infinity
    for (const el of refs) {
      if (!el) continue
      const rect = el.getBoundingClientRect()
      if (clientY >= rect.top && clientY <= rect.bottom) { target = el; break }
      const dist = clientY < rect.top ? rect.top - clientY : clientY - rect.bottom
      if (dist < bestDist) { bestDist = dist; target = el }
    }
    if (!target) return null
    const ctm = target.getScreenCTM()
    if (!ctm) return null
    const pt = target.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const p = pt.matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  // Annotation drag-to-reanchor (M7.5 §3.11 / design D5): pointerdown on an annotation
  // glyph starts tracking; a >4px move upgrades it to a drag (ghost overlay follows the
  // pointer, no layout reflow); on pointerup the drop resolves slot + band via
  // resolveAnnotationDropTarget. Below the threshold, the browser's own click still
  // fires afterward and is handled by handleClick as an ordinary select.
  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!onAnnotationReanchor) return
    const target = e.target as Element
    const hitEl = typeof target.closest === "function" ? target.closest(`[${DATA_HIT_ATTR}]`) : null
    const value = hitEl?.getAttribute(DATA_HIT_ATTR)
    const region = value ? parseDataHit(value) : null
    if (!region || region.kind !== "annotation") return
    const annotation = score.annotations.find((a) => a.id === region.annotationId)
    if (!annotation) return
    if (annotation.type === "rehearsal") return   // never dragged: the click still selects it
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = clientToScore(e.clientX, e.clientY)
    setDragState({
      annotationId: region.annotationId,
      text: annotation.type === "tempoChange" ? `♩=${annotation.value}` : annotation.value,
      startClientX: e.clientX,
      startClientY: e.clientY,
      dragging: false,
      curX: p?.x ?? 0,
      curY: p?.y ?? 0,
    })
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragState) return
    const dx = e.clientX - dragState.startClientX
    const dy = e.clientY - dragState.startClientY
    const p = clientToScore(e.clientX, e.clientY)
    if (!p) return
    if (!dragState.dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    setDragState({ ...dragState, dragging: true, curX: p.x, curY: p.y })
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragState) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    if (dragState.dragging) {
      const p = clientToScore(e.clientX, e.clientY)
      if (p) {
        const target = resolveAnnotationDropTarget(p.x, p.y, plan, score)
        if (target && onAnnotationReanchor) onAnnotationReanchor(dragState.annotationId, target)
      }
    } else {
      // Below the drag threshold: treat this as an ordinary click-select on the
      // annotation, dispatched directly (see suppressNextClickRef above) rather than
      // relying on the native "click" event to still target the right element.
      suppressNextClickRef.current = true
      onHit({ kind: "annotation", annotationId: dragState.annotationId }, { kind: "click", shiftKey: e.shiftKey })
    }
    setDragState(null)
  }

  // Escape cancels an in-progress drag without applying any mutation.
  useEffect(() => {
    if (!dragState?.dragging) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDragState(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [dragState?.dragging])

  // Ghost draws in the page bucket for its current curY, or it vanishes once curY leaves
  // the starting page's viewBox.
  const ghostPageIndex = dragState?.dragging ? pageIndexForY(plan, dragState.curY) : -1

  // Margins are already in the layout (converted from mm) — @page must add zero more.
  const pageSizeCssKeyword: Record<Score["displaySettings"]["pageSize"], string> = {
    A4: "A4", Letter: "letter", A3: "A3",
  }

  return (
    <div className="score-canvas-container min-w-0 flex-1 overflow-auto bg-[var(--score-canvas-workspace)] select-none">
      {createPortal(
        <style>{`@page { size: ${pageSizeCssKeyword[score.displaySettings.pageSize]}; margin: 0; }`}</style>,
        document.head,
      )}
      {plan.pages.map((page) => (
        <div
          key={page.pageIndex}
          className="score-page bg-[var(--score-canvas)] mx-auto"
          style={{
            breakInside: "avoid",
            breakBefore: page.pageIndex > 0 ? "page" : "auto",  // break before, not after — see PRINT_HEIGHT_GUARD_PX note above
            width: plan.canvasWidth * effectiveZoom,  // match svg width so this never clips/pads horizontally
            // guard only while printing — on screen it clipped the page-separation hairline (drawn at the exact bottom edge)
            height: page.height * effectiveZoom - (isPrinting ? PRINT_HEIGHT_GUARD_PX : 0),
            overflow: "hidden",
          }}
        >
          <svg
            ref={(el) => { pageSvgRefs.current[page.pageIndex] = el }}
            width={plan.canvasWidth * effectiveZoom}
            height={page.height * effectiveZoom}
            viewBox={`0 ${page.y} ${plan.canvasWidth} ${page.height}`}
            style={{ display: "block", width: plan.canvasWidth * effectiveZoom, height: page.height * effectiveZoom }}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleContextMenu}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <g id="header">
              {page.pageIndex === 0 ? headerElements : runningHeadElementsByPage[page.pageIndex]}
              {keyChangeElements[page.pageIndex]}
              {partLabelElements[page.pageIndex]}
            </g>
            <g id="barlines">{barlineElements[page.pageIndex]}</g>
            <g id="notes">{noteElements[page.pageIndex]}</g>
            <g id="overlines">{overlineElements[page.pageIndex]}</g>
            <g id="articulations">{articulationElements[page.pageIndex]}</g>
            <g id="footer">{footerElementsByPage[page.pageIndex]}</g>
            <g id="lyrics">{lyricElements[page.pageIndex]}{verseNumberElements[page.pageIndex]}</g>
            <g id="annotations">{annotationElements[page.pageIndex]}</g>
            <g id="chords">{chordElements[page.pageIndex]}</g>
            <g id="cursor" className="score-cursor-overlay">{cursorElements[page.pageIndex]}</g>
            <g id="slurs">{slurElements[page.pageIndex]}</g>
            <g id="voltas">{voltaElements[page.pageIndex]}</g>
            {effectiveViewMode === "page" && page.pageIndex < plan.pages.length - 1 && (
              // Drawn inside the page's own svg, not as document whitespace, so pages stay
              // contiguous in the DOM. Screen-only.
              <line
                className="screen-only"
                x1={0} y1={page.y + page.height}
                x2={plan.canvasWidth} y2={page.y + page.height}
                stroke="#9ca3af" strokeWidth={1} strokeDasharray="4 3"
                pointerEvents="none"
              />
            )}
            {dragState?.dragging && ghostPageIndex === page.pageIndex && (
              <g id="annotation-drag-ghost" className="score-cursor-overlay" pointerEvents="none" opacity={0.6}>
                <text
                  x={dragState.curX}
                  y={dragState.curY}
                  fontSize={score.displaySettings.fontSize * 0.85}
                  fontStyle="italic"
                  fill="rgba(30, 138, 94, 0.9)"
                >
                  {dragState.text}
                </text>
              </g>
            )}
          </svg>
        </div>
      ))}
    </div>
  )
}
