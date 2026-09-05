import type { Score, Note, Slur } from "@/src/model"
import type { LayoutPlan, NoteLayout, RowLayout } from "./layout"
import {
  OVERLINE_BOTTOM_GAP,
  OVERLINE_STROKE_WIDTH,
  OVERLINE_INTER_GAP,
  NOTE_BOTTOM_CLEARANCE,
  OCTAVE_DOT_STEP,
  OCTAVE_BELOW_EXTRA,
  numeralCapH,
  flattenRows,
} from "./layout"
import { DATA_HIT_ATTR, slurHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

const SLUR_STROKE_COLOR = "#1a1a1a"
const SLUR_SELECTED_COLOR = "rgba(59, 130, 246, 0.9)"
const SLUR_STROKE_WIDTH = 0.75
const SLUR_HIT_CORRIDOR_WIDTH = 6  // px — invisible widened stroke for a forgiving click target
const ARC_HEIGHT_MIN = 6    // px minimum arc height
const ARC_HEIGHT_MAX = 20   // px maximum arc height
const ARC_HEIGHT_SCALE = 0.08  // scales linearly with horizontal span
const SLUR_ANCHOR_GAP = 2   // px clearance above the topmost overline (or numeral cap if no overlines) — mirrored below for "below" slurs
const SLUR_RISE = 6         // px the arc rises (or descends, for "below") at the row edge for split slurs

// Leans INWARD (opposite of hairpin's outward lean in annotation-renderer.tsx). Don't merge
// the two helpers — would break both.
const SLUR_LEAN_RATIO = 0.125  // fraction of fontSize approximating half a numeral glyph's width

function arcHeight(span: number): number {
  return Math.min(ARC_HEIGHT_MAX, Math.max(ARC_HEIGHT_MIN, span * ARC_HEIGHT_SCALE))
}

// Just above the topmost overline, or above the numeral cap if there are none.
function noteAboveAnchorY(noteLayout: NoteLayout): number {
  const overlineTopY = noteLayout.overlineCount > 0
    ? noteLayout.topY - OVERLINE_BOTTOM_GAP - noteLayout.overlineCount * (OVERLINE_STROKE_WIDTH + OVERLINE_INTER_GAP)
    : noteLayout.topY
  return overlineTopY - SLUR_ANCHOR_GAP
}

// Just below the note's lowest content, extended for below-octave dots if present.
function noteBelowAnchorY(noteLayout: NoteLayout, note: Note | undefined, fontSize: number): number {
  const octave = note?.octave ?? 0
  let h = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
  if (octave < 0) h += OCTAVE_BELOW_EXTRA + (-octave - 1) * OCTAVE_DOT_STEP
  return noteLayout.y + h + SLUR_ANCHOR_GAP
}

// Symmetric dome arc: both endpoints share baselineY. `direction` bulges the dome up or down.
function buildArcPath(x1: number, x2: number, baselineY: number, spanWidth: number, direction: "above" | "below"): string {
  const apex = arcHeight(spanWidth)
  const midX = (x1 + x2) / 2
  const apexY = direction === "above" ? baselineY - apex : baselineY + apex
  return `M ${x1} ${baselineY} Q ${midX} ${apexY} ${x2} ${baselineY}`
}

// Asymmetric dome arc: apex goes beyond whichever endpoint is more extreme in `direction`.
function buildAsymmetricArcPath(x1: number, y1: number, x2: number, y2: number, direction: "above" | "below"): string {
  const span = Math.abs(x2 - x1)
  const apex = arcHeight(span)
  const midX = (x1 + x2) / 2
  const apexY = direction === "above" ? Math.min(y1, y2) - apex : Math.max(y1, y2) + apex
  return `M ${x1} ${y1} Q ${midX} ${apexY} ${x2} ${y2}`
}

function resolveNote(
  plan: LayoutPlan,
  noteId: string,
): { noteLayout: NoteLayout; rowLayout: RowLayout } | null {
  for (const row of flattenRows(plan)) {
    for (const measure of row.measures) {
      const nl = measure.noteLayouts[noteId]
      if (nl) return { noteLayout: nl, rowLayout: row }
    }
  }
  return null
}

function findNote(score: Score, partId: string, measureIndex: number, noteId: string): Note | undefined {
  const part = score.parts.find((p) => p.id === partId)
  return part?.measures[measureIndex]?.notes.find((n) => n.id === noteId)
}

// All spanned notes for `partId` in [loX, hiX] — clearance samples every note, not just the
// two endpoints, so a taller interior note can't punch through the arc.
function notesInRowSpan(row: RowLayout, partId: string, loX: number, hiX: number): NoteLayout[] {
  const eps = 0.01
  const result: NoteLayout[] = []
  for (const measure of row.measures) {
    for (const nl of Object.values(measure.noteLayouts)) {
      if (nl.partId === partId && nl.x >= loX - eps && nl.x <= hiX + eps) result.push(nl)
    }
  }
  return result.sort((a, b) => a.x - b.x)
}

// Leans start toward its right edge, end toward its left edge (half a numeral's width), so the
// arc looks attached beside the notehead. Falls back to raw centres if that would invert the span.
function leanEndpoints(startX: number, endX: number, fontSize: number): { startX: number; endX: number } {
  const lean = fontSize * SLUR_LEAN_RATIO
  const leanedStart = startX + lean
  const leanedEnd = endX - lean
  if (leanedStart >= leanedEnd) return { startX, endX }
  return { startX: leanedStart, endX: leanedEnd }
}

// Renders a visible arc plus an invisible widened hit-corridor sharing the same `d`.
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

// One whole-score pass, bucketed by page — resolveNote scans every row per lookup, so
// calling it once per page would be O(n²).
export function renderSlurs(
  plan: LayoutPlan,
  score: Score,
  editorState?: Pick<EditorState, "selectedSlurId">,
): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  if (score.slurs.length === 0) return elements

  const fontSize = score.displaySettings.fontSize

  for (const slur of score.slurs) {
    const startInfo = resolveNote(plan, slur.startNoteId)
    const endInfo   = resolveNote(plan, slur.endNoteId)
    if (!startInfo || !endInfo) continue

    const { noteLayout: startNl, rowLayout: startRow } = startInfo
    const { noteLayout: endNl,   rowLayout: endRow   } = endInfo
    const selected = editorState?.selectedSlurId === slur.id
    const direction = slur.direction

    if (startRow.rowIndex === endRow.rowIndex) {
      const loX = Math.min(startNl.x, endNl.x)
      const hiX = Math.max(startNl.x, endNl.x)
      const spanNotes = notesInRowSpan(startRow, slur.partId, loX, hiX)
      const sampled = spanNotes.length > 0 ? spanNotes : [startNl, endNl]

      const baselineY = direction === "above"
        ? Math.min(...sampled.map((nl) => noteAboveAnchorY(nl)))
        : Math.max(...sampled.map((nl) => {
            const note = findNote(score, slur.partId, nl.measureIndex, nl.noteId)
            return noteBelowAnchorY(nl, note, fontSize)
          }))

      const { startX, endX } = leanEndpoints(startNl.x, endNl.x, fontSize)
      const d = buildArcPath(startX, endX, baselineY, Math.abs(endX - startX), direction)
      elements[startRow.pageIndex].push(...renderArcWithHitCorridor(`slur-${slur.id}`, d, slur.id, selected))
    } else {
      renderSplitSlur(slur, startNl, endNl, startRow, endRow, plan, score, selected, elements)
    }
  }

  return elements
}

// Each segment lands in its own row's page bucket — a page break is a row break, so no new geometry needed.
function renderSplitSlur(
  slur: Slur,
  startNl: NoteLayout,
  endNl: NoteLayout,
  startRow: RowLayout,
  endRow: RowLayout,
  plan: LayoutPlan,
  score: Score,
  selected: boolean,
  elementsByPage: React.ReactElement[][],
): void {
  const { partId, direction } = slur
  const fontSize = score.displaySettings.fontSize
  const rise = direction === "above" ? -SLUR_RISE : SLUR_RISE

  // Start-row: arc rises/descends from the note to the row's right edge.
  const startAnchorY = direction === "above" ? noteAboveAnchorY(startNl) : noteBelowAnchorY(startNl, findNote(score, partId, startNl.measureIndex, startNl.noteId), fontSize)
  const lastStartMeasure = startRow.measures[startRow.measures.length - 1]
  const rowRightEdge = lastStartMeasure ? lastStartMeasure.x + lastStartMeasure.width : startNl.x
  const { startX: leanedStartX } = leanEndpoints(startNl.x, rowRightEdge, fontSize)
  elementsByPage[startRow.pageIndex].push(...renderArcWithHitCorridor(
    `slur-${slur.id}-start`,
    buildAsymmetricArcPath(leanedStartX, startAnchorY, rowRightEdge, startAnchorY + rise, direction),
    slur.id,
    selected,
  ))

  // End-row: dome arc from the row's left edge to the end note.
  const endAnchorY = direction === "above" ? noteAboveAnchorY(endNl) : noteBelowAnchorY(endNl, findNote(score, partId, endNl.measureIndex, endNl.noteId), fontSize)
  const rowLeftEdge = endRow.contentX
  const { endX: leanedEndX } = leanEndpoints(rowLeftEdge, endNl.x, fontSize)
  elementsByPage[endRow.pageIndex].push(...renderArcWithHitCorridor(
    `slur-${slur.id}-end`,
    buildAsymmetricArcPath(rowLeftEdge, endAnchorY + rise, leanedEndX, endAnchorY, direction),
    slur.id,
    selected,
  ))

  // Interior rows (3+ row spans): shallow dome arc 30% toward partBaseline; below-content mirror for "below".
  const rows = flattenRows(plan)
  for (let ri = startRow.rowIndex + 1; ri < endRow.rowIndex; ri++) {
    const interiorRow = rows.find((r) => r.rowIndex === ri)
    if (!interiorRow) continue
    const partTop = interiorRow.partTops[partId] ?? interiorRow.y
    const partBaseline = interiorRow.partBaselines[partId]
    const interiorAnchorY = direction === "above"
      ? (partBaseline !== undefined ? partTop + (partBaseline - partTop) * 0.3 : partTop + 8)
      : (partBaseline !== undefined ? partBaseline + (partBaseline - partTop) * 0.3 + NOTE_BOTTOM_CLEARANCE : partTop + 8)
    const lastMeasure = interiorRow.measures[interiorRow.measures.length - 1]
    const rightEdge = lastMeasure ? lastMeasure.x + lastMeasure.width : interiorRow.contentX
    elementsByPage[interiorRow.pageIndex].push(...renderArcWithHitCorridor(
      `slur-${slur.id}-row${ri}`,
      buildArcPath(interiorRow.contentX, rightEdge, interiorAnchorY, Math.abs(rightEdge - interiorRow.contentX), direction),
      slur.id,
      selected,
    ))
  }
}
