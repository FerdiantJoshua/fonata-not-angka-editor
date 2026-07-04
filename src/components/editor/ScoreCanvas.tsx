import { useEffect, useMemo } from "react"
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
import type { EditorState } from "@/src/store/useEditorStore"

export interface ScoreCanvasProps {
  score: Score
  displaySettings: ScoreDisplaySettings
  zoom: number
  selectedNoteId: string | null
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selection" | "activeLyricLine" | "lyricDraft" | "selectedAnnotationId" | "annotationBand" | "activePart">
  onNoteClick: (partId: string, measureIndex: number, noteId: string) => void
}

const A4_WIDTH = 794  // A4 width in px at 96dpi

export function ScoreCanvas({
  score,
  zoom,
  editorState,
  onNoteClick,
}: ScoreCanvasProps) {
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
    () => renderSlurs(plan, score),
    [plan, score],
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

  return (
    <div
      // ref={containerRef}
      className="flex-1 overflow-auto bg-[var(--score-canvas)]"
      onClick={() => onNoteClick("", -1, "")}
    >
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${plan.canvasWidth} ${plan.canvasHeight}`}
        style={{ display: "block" }}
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
      </svg>
    </div>
  )
}
