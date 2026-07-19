import type { Score, Annotation } from "@/src/model"
import { SCORE_FONT, MEASURE_LEFT_PAD } from "@/src/model"
import type { LayoutPlan, RowLayout, NoteLayout, MeasureLayout } from "./layout"
import { ANNOTATION_FONT_SCALE, ANNOTATION_STACK_STEP_EXTRA } from "./layout"
import { annotationHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Tunable visual constants ───────────────────────────────────────────────────
const ANNOTATION_TEXT_FILL = "#1a1a1a"
const SELECTION_FILL = "rgba(59, 130, 246, 0.18)"   // selected-annotation highlight
const SELECTION_PAD = 2                              // px padding around selected text
const CURSOR_COLOR = "rgba(59, 130, 246, 0.85)"
const CURSOR_GUIDE_FILL = "rgba(59, 130, 246, 0.10)" // subtle full-width system-band tint
const CURSOR_CARET_W = 1.5                           // px width of the part-band caret
const CURSOR_LABEL_SCALE = 0.62                      // cursor label size relative to fontSize

// ── Cached canvas text measurement ──────────────────────────────────────────────
const _measureCache = new Map<string, number>()
function measureText(text: string, size: number, bold: boolean): number {
  if (text === "") return 0
  const key = `${size}:${bold ? "b" : "n"}:${text}`
  const hit = _measureCache.get(key)
  if (hit !== undefined) return hit
  let w = text.length * size * 0.5  // fallback estimate
  try {
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    if (ctx) {
      ctx.font = `${bold ? "bold " : ""}italic ${size}px serif`
      w = ctx.measureText(text).width
    }
  } catch {
    // fall through to estimate
  }
  _measureCache.set(key, w)
  return w
}

// Presentation text for an annotation (tempoChange gets a ♩= prefix; value stores bare text).
function displayText(annotation: Annotation): string {
  if (annotation.type === "tempoChange") return `♩=${annotation.value}`
  return annotation.value
}

// Pass 10 — annotation renderer (M5).
// Draws dynamic / text / modulationCue / tempoChange annotations in the system band
// (partId:null) or per-part bands, anchored at the note's x. keyChange is NOT handled
// here — it is rendered by renderKeyChangeLabels from Measure.keyChange. Also draws the
// selection highlight and the transient annotation-mode cursor (reserves no space).
export function renderAnnotations(
  plan: LayoutPlan,
  score: Score,
  editorState: Pick<EditorState, "mode" | "cursorPosition" | "selectedAnnotationId" | "annotationBand">,
): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const fontSize = ds.fontSize * ANNOTATION_FONT_SCALE

  // noteId → { NoteLayout, RowLayout }
  const noteMap = new Map<string, { nl: NoteLayout; row: RowLayout }>()
  // measureIndex → { MeasureLayout, RowLayout }
  const measureMap = new Map<number, { ml: MeasureLayout; row: RowLayout }>()
  for (const row of plan.rows) {
    for (const ml of row.measures) {
      measureMap.set(ml.measureIndex, { ml, row })
      for (const id in ml.noteLayouts) {
        noteMap.set(id, { nl: ml.noteLayouts[id], row })
      }
    }
  }

  // Resolve the left-edge anchor x + row for an annotation.
  function resolveAnchor(a: Annotation): { x: number; row: RowLayout } | null {
    if (a.noteId) {
      const hit = noteMap.get(a.noteId)
      if (!hit) return null
      return { x: hit.nl.slotX, row: hit.row }
    }
    // Measure-anchored (noteId null): anchor at the measure's first slot left edge.
    const mhit = measureMap.get(a.measureIndex)
    if (!mhit) return null
    const firstSlot = mhit.ml.tickSlots[0]
    const x = firstSlot ? mhit.ml.x + firstSlot.x : mhit.ml.x + MEASURE_LEFT_PAD
    return { x, row: mhit.row }
  }

  // Band baseline y for an annotation (system band vs per-part band).
  function bandBaseline(a: Annotation, row: RowLayout): number | null {
    if (a.partId === null) {
      return row.systemAnnotationTop
    }
    const top = row.partAnnotationTops[a.partId]
    return top ?? null
  }

  const inAnnotationMode = editorState.mode === "annotation"

  // Types this pass is responsible for. keyChange is NOT one of them — it is drawn by
  // renderKeyChangeLabels from Measure.keyChange. This guard also defends against stale
  // persisted data that may still contain a legacy "keyChange" annotation.
  const RENDERABLE = new Set(["dynamic", "text", "modulationCue", "tempoChange"])

  // Precompute vertical stack index and group size for co-located annotations
  // (same partId + measureIndex + noteId). Annotations stack bottom-up: the first
  // annotation in score.annotations sits closest to the notes; subsequent ones
  // appear above it, away from the notes.
  const stackIndexMap = new Map<string, number>()
  const groupSizeMap = new Map<string, number>()
  {
    const groupCount = new Map<string, number>()
    for (const a of score.annotations) {
      if (!RENDERABLE.has(a.type)) continue
      const key = `${a.partId ?? "__sys__"}:${a.measureIndex}:${a.noteId ?? ""}`
      const idx = groupCount.get(key) ?? 0
      stackIndexMap.set(a.id, idx)
      groupCount.set(key, idx + 1)
    }
    // Propagate final group sizes back to every annotation in the group.
    for (const a of score.annotations) {
      if (!RENDERABLE.has(a.type)) continue
      const key = `${a.partId ?? "__sys__"}:${a.measureIndex}:${a.noteId ?? ""}`
      groupSizeMap.set(a.id, groupCount.get(key) ?? 1)
    }
  }
  // Layout reserves band height with the same step (computeAnnotationBandMetrics).
  const STACK_STEP = fontSize + ANNOTATION_STACK_STEP_EXTRA

  // Row-wide max depth per (rowIndex, partId or system): the layout allocates band height based on
  // the deepest co-located stack in the row. Single annotations must anchor to the BOTTOM
  // of this full band (not the top), so the stacking formula needs the row-wide max depth,
  // not just the local group size.
  const rowPartMaxDepthMap = new Map<string, number>()
  for (const a of score.annotations) {
    if (!RENDERABLE.has(a.type) || a.partId === null) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const localDepth = groupSizeMap.get(a.id) ?? 1
    const rowKey = `${anchor.row.rowIndex}:${a.partId}`
    rowPartMaxDepthMap.set(rowKey, Math.max(rowPartMaxDepthMap.get(rowKey) ?? 0, localDepth))
  }
  const rowSysMaxDepthMap = new Map<number, number>()
  for (const a of score.annotations) {
    if (!RENDERABLE.has(a.type) || a.partId !== null) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const localDepth = groupSizeMap.get(a.id) ?? 1
    rowSysMaxDepthMap.set(anchor.row.rowIndex, Math.max(rowSysMaxDepthMap.get(anchor.row.rowIndex) ?? 0, localDepth))
  }

  // ── Annotation glyphs (+ selection highlight) ──
  for (const a of score.annotations) {
    if (!RENDERABLE.has(a.type)) continue
    const anchor = resolveAnchor(a)
    if (!anchor) continue
    const baseline = bandBaseline(a, anchor.row)
    if (baseline === null) continue

    const stackIdx = stackIndexMap.get(a.id) ?? 0
    const groupSize = groupSizeMap.get(a.id) ?? 1
    // Bottom-up within the full row band: use the row-wide max depth so that a single
    // annotation (groupSize=1) still anchors to the bottom slot of the band, not the top.
    const rowMaxDepth = a.partId !== null
      ? (rowPartMaxDepthMap.get(`${anchor.row.rowIndex}:${a.partId}`) ?? groupSize)
      : (rowSysMaxDepthMap.get(anchor.row.rowIndex) ?? groupSize)
    const stackedBaseline = baseline + (rowMaxDepth - 1 - stackIdx) * STACK_STEP

    const text = displayText(a)
    const bold = a.type === "dynamic"
    const italic = a.type === "dynamic" ? true : a.italic

    if (inAnnotationMode && a.id === editorState.selectedAnnotationId) {
      const w = measureText(text, fontSize, bold)
      elements.push(
        <rect
          key={`ann-sel-${a.id}`}
          x={anchor.x - SELECTION_PAD}
          y={stackedBaseline - fontSize + SELECTION_PAD / 2}
          width={w + SELECTION_PAD * 2}
          height={fontSize + SELECTION_PAD}
          rx={2}
          ry={2}
          fill={SELECTION_FILL}
          stroke="none"
          pointerEvents="none"
        />,
      )
    }

    // Invisible bounding hit target behind the glyph ink, so a click anywhere on/around
    // the glyph (not just on painted strokes) resolves to this annotation (M7.5-fix §5.2).
    const hitW = measureText(text, fontSize, bold)
    elements.push(
      <rect
        key={`annhit-${a.id}`}
        x={anchor.x - SELECTION_PAD}
        y={stackedBaseline - fontSize + SELECTION_PAD / 2}
        width={hitW + SELECTION_PAD * 2}
        height={fontSize + SELECTION_PAD}
        fill="transparent"
        data-hit={annotationHitValue(a.id)}
        style={{ cursor: "pointer" }}
      />,
    )

    elements.push(
      <text
        key={`ann-${a.id}`}
        x={anchor.x}
        y={stackedBaseline}
        textAnchor="start"
        dominantBaseline="auto"
        fontFamily={SCORE_FONT}
        fontSize={fontSize}
        fontWeight={bold ? "bold" : "normal"}
        fontStyle={italic ? "italic" : "normal"}
        fill={ANNOTATION_TEXT_FILL}
        data-hit={annotationHitValue(a.id)}
        style={{ cursor: "pointer" }}
      >
        {text}
      </text>,
    )
  }

  // ── Transient annotation cursor (drawn on the fly; reserves no layout space) ──
  if (inAnnotationMode && editorState.cursorPosition) {
    const { partId, measureIndex, noteIndex } = editorState.cursorPosition
    const part = score.parts.find((p) => p.id === partId)
    const cursorNote = part?.measures[measureIndex]?.notes[noteIndex]
    const labelSize = ds.fontSize * CURSOR_LABEL_SCALE

    if (cursorNote) {
      const hit = noteMap.get(cursorNote.id)
      if (hit) {
        const { nl, row } = hit
        if (editorState.annotationBand === "system") {
          // Full-width guide across the row, labeled ALL.
          const y = row.systemAnnotationTop ?? (row.barNumberBoxBottom + fontSize)
          const x1 = ds.margins.left
          const x2 = plan.canvasWidth - ds.margins.right
          elements.push(
            <rect
              key="ann-cursor-sys-bg"
              x={x1}
              y={y - fontSize}
              width={x2 - x1}
              height={fontSize + 2}
              fill={CURSOR_GUIDE_FILL}
              stroke="none"
              pointerEvents="none"
            />,
            <line
              key="ann-cursor-sys-line"
              x1={x1}
              y1={y + 1}
              x2={x2}
              y2={y + 1}
              stroke={CURSOR_COLOR}
              strokeWidth={1}
              strokeDasharray="4 3"
              pointerEvents="none"
            />,
            <text
              key="ann-cursor-sys-label"
              x={x1 + 2}
              y={y - 1}
              textAnchor="start"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              fontSize={labelSize}
              fontWeight="bold"
              fill={CURSOR_COLOR}
            >
              ALL
            </text>,
          )
          // Slot tick so the horizontal position is visible too.
          elements.push(
            <line
              key="ann-cursor-sys-tick"
              x1={nl.slotX}
              y1={y - fontSize}
              x2={nl.slotX}
              y2={y + 2}
              stroke={CURSOR_COLOR}
              strokeWidth={CURSOR_CARET_W}
              pointerEvents="none"
            />,
          )
        } else {
          // Localized caret just above this part's notes, labeled with the part name.
          const caretBottom = nl.topY - 1
          const caretTop = caretBottom - fontSize
          elements.push(
            <line
              key="ann-cursor-caret"
              x1={nl.slotX}
              y1={caretTop}
              x2={nl.slotX}
              y2={caretBottom}
              stroke={CURSOR_COLOR}
              strokeWidth={CURSOR_CARET_W}
              pointerEvents="none"
            />,
            <text
              key="ann-cursor-label"
              x={nl.slotX + 3}
              y={caretTop + labelSize}
              textAnchor="start"
              dominantBaseline="auto"
              fontFamily={SCORE_FONT}
              fontSize={labelSize}
              fontWeight="bold"
              fill={CURSOR_COLOR}
            >
              {part?.name?.charAt(0) ?? "?"}
            </text>,
          )
        }
      }
    }
  }

  return elements
}
