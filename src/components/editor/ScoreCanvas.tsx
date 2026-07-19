import { useEffect, useMemo, useRef, useState } from "react"
import type { Score, ScoreDisplaySettings } from "@/src/model"
import { computeLayout, assertTickAlignment } from "@/src/renderer/layout"
import { renderNotes } from "@/src/renderer/note-renderer"
import { renderOverlines } from "@/src/renderer/overline-renderer"
import { renderArticulations } from "@/src/renderer/articulation-renderer"
import { renderBarlines } from "@/src/renderer/barline-renderer"
import { renderHeader, renderFooter, renderKeyChangeLabels, renderPartLabels } from "@/src/renderer/header-renderer"
import { renderCursor } from "@/src/renderer/cursor-renderer"
import { renderSlurs } from "@/src/renderer/slur-renderer"
import { renderLyrics } from "@/src/renderer/lyric-renderer"
import { renderAnnotations } from "@/src/renderer/annotation-renderer"
import { hitTest, parseDataHit, resolveAnnotationDropTarget, DATA_HIT_ATTR, type HitRegion } from "@/src/renderer/hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

export interface ScoreCanvasProps {
  score: Score
  displaySettings: ScoreDisplaySettings
  zoom: number
  selectedNoteId: string | null
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection" | "activeLyricLine" | "lyricDraft" | "selectedAnnotationId" | "annotationBand" | "activePart" | "selectedSlurId">
  onHit: (region: HitRegion, gesture: { kind: "click" | "dblclick" | "contextmenu"; shiftKey: boolean }) => void
  onAnnotationReanchor?: (annotationId: string, target: { partId: string | null; measureIndex: number; noteId: string | null }) => void
}

const A4_WIDTH = 794  // A4 width in px at 96dpi
const DRAG_THRESHOLD = 4  // px — pointer movement before a pointerdown on an annotation becomes a drag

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
  zoom,
  editorState,
  onHit,
  onAnnotationReanchor,
}: ScoreCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragState, setDragState] = useState<AnnotationDragState | null>(null)
  // `setPointerCapture` (called on every annotation pointerdown, not just drags — see
  // handlePointerDown) can redirect the browser's native "click" event target to the
  // capturing element (the <svg> root) instead of the original annotation glyph, which
  // makes closest("[data-hit]") miss and fall through to the imprecise geometric
  // hitTest() fallback. handlePointerUp dispatches the click itself in that case and
  // sets this flag so the native click that still follows doesn't double-dispatch (or
  // worse, override the just-applied selection with a stale geometric guess).
  const suppressNextClickRef = useRef(false)
  // Can use this if we want to enable responsive width
  //
  // const containerRef = useRef<HTMLDivElement>(null)
  // const [canvasWidth, setCanvasWidth] = useState(A4_WIDTH)

  // // Observe container width for responsive layout
  // useEffect(() => {
  //   const el = containerRef.current
  //   if (!el) return
  //   const obs = new ResizeObserver((entries) => {
  //     const w = entries[0]?.contentRect.width
  //     if (w && w > 0) setCanvasWidth(Math.floor(w / zoom))
  //   })
  //   obs.observe(el)
  //   return () => obs.disconnect()
  // }, [zoom])

  // const plan = useMemo(
  //   () => computeLayout(score, canvasWidth),
  //   [score, canvasWidth],
  // )

  const plan = useMemo(
    () => computeLayout(score, A4_WIDTH),
    [score],
  )

  const { elements: noteElements, measureData } = useMemo(
    () => renderNotes(plan, score),
    [plan, score],
  )

  const { elements: overlineElements, articulationAnchors } = useMemo(
    () => renderOverlines(measureData),
    [measureData],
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
    () => renderHeader(score, plan.canvasWidth),
    [score, plan.canvasWidth],
  )

  const footerElements = useMemo(
    () => renderFooter(score, plan.canvasWidth, plan.canvasHeight),
    [score, plan.canvasWidth, plan.canvasHeight],
  )

  const keyChangeElements = useMemo(
    () => renderKeyChangeLabels(plan, score),
    [plan, score],
  )

  const partLabelElements = useMemo(
    () => renderPartLabels(plan, score),
    [plan, score],
  )

  const cursorElements = useMemo(
    () => renderCursor(plan, score, editorState),
    [plan, score, editorState],
  )

  const slurElements = useMemo(
    () => renderSlurs(plan, score, editorState),
    [plan, score, editorState.selectedSlurId],
  )

  const lyricElements = useMemo(
    () => renderLyrics(plan, score, editorState),
    [plan, score, editorState.mode, editorState.cursorPosition, editorState.activeLyricLine, editorState.lyricDraft],
  )

  const annotationElements = useMemo(
    () => renderAnnotations(plan, score, editorState),
    [plan, score, editorState.mode, editorState.cursorPosition, editorState.selectedAnnotationId, editorState.annotationBand],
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

  const svgWidth = plan.canvasWidth * zoom
  const svgHeight = plan.canvasHeight * zoom

  // Converts a pointer event's client coordinates to a HitRegion (M7.5 §4.5 / D1–D2):
  // data-hit overlay attribute first, geometric hitTest() fallback. Coordinate conversion
  // goes through getScreenCTM().inverse() so it stays correct under zoom/scroll.
  function resolveEventRegion(e: React.MouseEvent<SVGSVGElement>): HitRegion | null {
    const target = e.target as Element
    const hitEl = typeof target.closest === "function" ? target.closest(`[${DATA_HIT_ATTR}]`) : null
    if (hitEl) {
      const value = hitEl.getAttribute(DATA_HIT_ATTR)
      const region = value ? parseDataHit(value) : null
      if (region) return region
    }
    const svg = svgRef.current
    if (!svg) return null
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

  // Converts client coords to SVG user-space coords (same conversion as resolveEventRegion).
  function toSvgPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const svg = svgRef.current
    if (!svg) return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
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
    svgRef.current?.setPointerCapture(e.pointerId)
    const p = toSvgPoint(e.clientX, e.clientY)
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
    const p = toSvgPoint(e.clientX, e.clientY)
    if (!p) return
    if (!dragState.dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    setDragState({ ...dragState, dragging: true, curX: p.x, curY: p.y })
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragState) return
    svgRef.current?.releasePointerCapture(e.pointerId)
    if (dragState.dragging) {
      const p = toSvgPoint(e.clientX, e.clientY)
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

  return (
    <div
      // ref={containerRef}
      className="flex-1 overflow-auto bg-[var(--score-canvas)] select-none"
    >
      <svg
        ref={svgRef}
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${plan.canvasWidth} ${plan.canvasHeight}`}
        style={{ display: "block" }}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <g id="header">
          {headerElements}
          {keyChangeElements}
          {partLabelElements}
        </g>
        <g id="barlines">{barlineElements}</g>
        <g id="notes">{noteElements}</g>
        <g id="overlines">{overlineElements}</g>
        <g id="articulations">{articulationElements}</g>
        <g id="footer">{footerElements}</g>
        <g id="lyrics">{lyricElements}</g>
        <g id="annotations">{annotationElements}</g>
        <g id="cursor">{cursorElements}</g>
        <g id="slurs">{slurElements}</g>
        {dragState?.dragging && (
          <g id="annotation-drag-ghost" pointerEvents="none" opacity={0.6}>
            <text
              x={dragState.curX}
              y={dragState.curY}
              fontSize={score.displaySettings.fontSize * 0.85}
              fontStyle="italic"
              fill="rgba(59, 130, 246, 0.9)"
            >
              {dragState.text}
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}
