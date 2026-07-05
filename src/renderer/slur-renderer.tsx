import type { Score } from "@/src/model"
import type { LayoutPlan, NoteLayout, RowLayout } from "./layout"
import { OVERLINE_BOTTOM_GAP, OVERLINE_STROKE_WIDTH, OVERLINE_INTER_GAP } from "./layout"
import { DATA_HIT_ATTR, slurHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

const SLUR_STROKE_COLOR = "#1a1a1a"
const SLUR_SELECTED_COLOR = "rgba(59, 130, 246, 0.9)"
const SLUR_STROKE_WIDTH = 0.75
const SLUR_HIT_CORRIDOR_WIDTH = 6  // px — invisible widened stroke for a forgiving click target (M7.5)
const ARC_HEIGHT_MIN = 6    // px minimum arc height
const ARC_HEIGHT_MAX = 20   // px maximum arc height
const ARC_HEIGHT_SCALE = 0.08  // scales linearly with horizontal span
const SLUR_ANCHOR_GAP = 2   // px clearance above the topmost overline (or numeral cap if no overlines)
const SLUR_RISE = 6         // px the arc rises at the row edge for split slurs

function arcHeight(span: number): number {
  return Math.min(ARC_HEIGHT_MAX, Math.max(ARC_HEIGHT_MIN, span * ARC_HEIGHT_SCALE))
}

// Y coordinate where the slur arc endpoint sits — just above the topmost overline.
// For notes with no overlines, just above the numeral cap.
// Articulations live further up but are rendered below slurs in DOM order (Pass 3b < Pass 8).
function noteSlurAnchorY(noteLayout: NoteLayout): number {
  const overlineTopY = noteLayout.overlineCount > 0
    ? noteLayout.topY - OVERLINE_BOTTOM_GAP - noteLayout.overlineCount * (OVERLINE_STROKE_WIDTH + OVERLINE_INTER_GAP)
    : noteLayout.topY
  return overlineTopY - SLUR_ANCHOR_GAP
}

// Symmetric dome arc: both endpoints share the same baseline Y.
function buildArcPath(x1: number, x2: number, baselineY: number, spanWidth: number): string {
  const apex = arcHeight(spanWidth)
  const midX = (x1 + x2) / 2
  const apexY = baselineY - apex
  return `M ${x1} ${baselineY} Q ${midX} ${apexY} ${x2} ${baselineY}`
}

// Asymmetric dome arc: endpoints at different Y values, dome apex above the higher endpoint.
// Used for split-slur start/end row segments where the row-edge end is slightly risen.
function buildAsymmetricArcPath(x1: number, y1: number, x2: number, y2: number): string {
  const span = Math.abs(x2 - x1)
  const apex = arcHeight(span)
  const midX = (x1 + x2) / 2
  const apexY = Math.min(y1, y2) - apex
  return `M ${x1} ${y1} Q ${midX} ${apexY} ${x2} ${y2}`
}

function resolveNote(
  plan: LayoutPlan,
  noteId: string,
): { noteLayout: NoteLayout; rowLayout: RowLayout } | null {
  for (const row of plan.rows) {
    for (const measure of row.measures) {
      const nl = measure.noteLayouts[noteId]
      if (nl) return { noteLayout: nl, rowLayout: row }
    }
  }
  return null
}

// Renders one visible arc `<path>` plus an invisible widened hit-corridor `<path>`
// sharing the same `d`, both carrying the slur's `data-hit` value (M7.5 §4.5 / D1).
function renderArcWithHitCorridor(key: string, d: string, slurId: string, selected: boolean): React.ReactElement[] {
  const hitValue = slurHitValue(slurId)
  return [
    <path
      key={`${key}-hit`}
      d={d}
      fill="none"
      stroke="transparent"
      strokeWidth={SLUR_HIT_CORRIDOR_WIDTH}
      data-hit={hitValue}
      style={{ cursor: "pointer" }}
    />,
    <path
      key={key}
      d={d}
      fill="none"
      stroke={selected ? SLUR_SELECTED_COLOR : SLUR_STROKE_COLOR}
      strokeWidth={selected ? SLUR_STROKE_WIDTH + 0.5 : SLUR_STROKE_WIDTH}
      data-hit={hitValue}
      style={{ cursor: "pointer" }}
    />,
  ]
}

export function renderSlurs(
  plan: LayoutPlan,
  score: Score,
  editorState?: Pick<EditorState, "selectedSlurId">,
): React.ReactElement[] {
  if (score.slurs.length === 0) return []

  const elements: React.ReactElement[] = []

  for (const slur of score.slurs) {
    const startInfo = resolveNote(plan, slur.startNoteId)
    const endInfo   = resolveNote(plan, slur.endNoteId)
    if (!startInfo || !endInfo) continue

    const { noteLayout: startNl, rowLayout: startRow } = startInfo
    const { noteLayout: endNl,   rowLayout: endRow   } = endInfo
    const selected = editorState?.selectedSlurId === slur.id

    if (startRow.rowIndex === endRow.rowIndex) {
      // Same row: single arc. Use the higher (smaller Y) of the two anchor points
      // so the arc clears both notes' overlines.
      const baselineY = Math.min(noteSlurAnchorY(startNl), noteSlurAnchorY(endNl))
      const d = buildArcPath(startNl.x, endNl.x, baselineY, Math.abs(endNl.x - startNl.x))
      elements.push(...renderArcWithHitCorridor(`slur-${slur.id}`, d, slur.id, selected))
    } else {
      elements.push(...renderSplitSlur(slur.id, slur.partId, startNl, endNl, startRow, endRow, plan, selected))
    }
  }

  return elements
}

function renderSplitSlur(
  slurId: string,
  partId: string,
  startNl: NoteLayout,
  endNl: NoteLayout,
  startRow: RowLayout,
  endRow: RowLayout,
  plan: LayoutPlan,
  selected: boolean,
): React.ReactElement[] {
  const elements: React.ReactElement[] = []

  // Start-row: arc rises from the note, exits at the row right edge going upward.
  // Control point at (rowRightEdge, startAnchorY) makes the arc start horizontal and
  // curve smoothly up to the exit point at (rowRightEdge, startAnchorY - SLUR_RISE).
  const startAnchorY = noteSlurAnchorY(startNl)
  const lastStartMeasure = startRow.measures[startRow.measures.length - 1]
  const rowRightEdge = lastStartMeasure ? lastStartMeasure.x + lastStartMeasure.width : startNl.x
  elements.push(...renderArcWithHitCorridor(
    `slur-${slurId}-start`,
    buildAsymmetricArcPath(startNl.x, startAnchorY, rowRightEdge, startAnchorY - SLUR_RISE),
    slurId,
    selected,
  ))

  // End-row: dome arc from row left edge (elevated by SLUR_RISE) down to the end note.
  const endAnchorY = noteSlurAnchorY(endNl)
  const rowLeftEdge = endRow.contentX
  elements.push(...renderArcWithHitCorridor(
    `slur-${slurId}-end`,
    buildAsymmetricArcPath(rowLeftEdge, endAnchorY - SLUR_RISE, endNl.x, endAnchorY),
    slurId,
    selected,
  ))

  // Interior rows (3+ row spans): shallow dome arc near the overline level of that row.
  // Use 30% from partTop toward partBaseline — avoids sticking to the very top of above-space.
  for (let ri = startRow.rowIndex + 1; ri < endRow.rowIndex; ri++) {
    const interiorRow = plan.rows[ri]
    if (!interiorRow) continue
    const partTop = interiorRow.partTops[partId] ?? interiorRow.y
    const partBaseline = interiorRow.partBaselines[partId]
    const interiorAnchorY = partBaseline !== undefined
      ? partTop + (partBaseline - partTop) * 0.3
      : partTop + 8
    const lastMeasure = interiorRow.measures[interiorRow.measures.length - 1]
    const rightEdge = lastMeasure ? lastMeasure.x + lastMeasure.width : interiorRow.contentX
    elements.push(...renderArcWithHitCorridor(
      `slur-${slurId}-row${ri}`,
      buildArcPath(interiorRow.contentX, rightEdge, interiorAnchorY, Math.abs(rightEdge - interiorRow.contentX)),
      slurId,
      selected,
    ))
  }

  return elements
}
