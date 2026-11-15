import type { Score, Note, Slur } from "@/src/model"
import { voiceLineCount, voiceLinePitch } from "@/src/model/accessors"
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
const SLUR_SELECTED_COLOR = "rgba(30, 138, 94, 0.9)"
const SLUR_STROKE_WIDTH = 0.75
const SLUR_HIT_CORRIDOR_WIDTH = 6  // px — invisible widened stroke for a forgiving click target
const ARC_HEIGHT_MIN = 6    // px minimum arc height
const ARC_HEIGHT_MAX = 20   // px maximum arc height
const ARC_HEIGHT_SCALE = 0.08  // scales linearly with horizontal span
const SLUR_ANCHOR_GAP = 2   // px clearance above the topmost overline (or numeral cap if no overlines) — mirrored below for "below" slurs
const SPLIT_SEGMENT_MIN_WIDTH = 24  // px — min width of a row-crossing piece; the open end moves past the row edge to reach it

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
// A split note anchors below its bottom voice line, using that line's octave.
function noteBelowAnchorY(noteLayout: NoteLayout, note: Note | undefined, fontSize: number): number {
  const bottomLine = note ? voiceLineCount(note) : 1
  const octave = (note ? voiceLinePitch(note, bottomLine)?.octave : undefined) ?? note?.octave ?? 0
  let h = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
  if (octave < 0) h += OCTAVE_BELOW_EXTRA + (-octave - 1) * OCTAVE_DOT_STEP
  return noteLayout.bottomY + h + SLUR_ANCHOR_GAP
}

// Symmetric dome arc: both endpoints share baselineY. `direction` bulges the dome up or down.
function buildArcPath(x1: number, x2: number, baselineY: number, spanWidth: number, direction: "above" | "below"): string {
  const apex = arcHeight(spanWidth)
  const midX = (x1 + x2) / 2
  const apexY = direction === "above" ? baselineY - apex : baselineY + apex
  return `M ${x1} ${baselineY} Q ${midX} ${apexY} ${x2} ${baselineY}`
}

// Half a dome: de Casteljau at t = 0.5 of an in-row arc twice this wide.
// Note end: same start tangent as in-row. Open end: flat, at the apex. No hook.
function buildHalfDomePath(noteX: number, openX: number, baselineY: number, direction: "above" | "below", openEndIsRight: boolean): string {
  const apex = arcHeight(2 * Math.abs(openX - noteX))
  const controlY = direction === "above" ? baselineY - apex : baselineY + apex
  const openY = (baselineY + controlY) / 2
  const midX = (noteX + openX) / 2
  return openEndIsRight
    ? `M ${noteX} ${baselineY} Q ${midX} ${openY} ${openX} ${openY}`
    : `M ${openX} ${openY} Q ${midX} ${openY} ${noteX} ${baselineY}`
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

// Top above-anchor (or lowest below-anchor) over `notes`, so a tall note can't poke through. null if no notes.
function sampledBaselineY(notes: NoteLayout[], score: Score, partId: string, direction: "above" | "below", fontSize: number): number | null {
  if (notes.length === 0) return null
  return direction === "above"
    ? Math.min(...notes.map((nl) => noteAboveAnchorY(nl)))
    : Math.max(...notes.map((nl) => noteBelowAnchorY(nl, findNote(score, partId, nl.measureIndex, nl.noteId), fontSize)))
}

function rowRightEdgeOf(row: RowLayout): number {
  const lastMeasure = row.measures[row.measures.length - 1]
  return lastMeasure ? lastMeasure.x + lastMeasure.width : row.contentX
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

  // Start piece: half dome from the note, open and flat at the row's right edge.
  const startRowRightEdge = rowRightEdgeOf(startRow)
  const startBaselineY = sampledBaselineY(notesInRowSpan(startRow, partId, startNl.x, startRowRightEdge), score, partId, direction, fontSize)
    ?? sampledBaselineY([startNl], score, partId, direction, fontSize)!
  const { startX: leanedStartX } = leanEndpoints(startNl.x, startRowRightEdge, fontSize)
  const startOpenX = Math.max(startRowRightEdge, leanedStartX + SPLIT_SEGMENT_MIN_WIDTH)
  elementsByPage[startRow.pageIndex].push(...renderArcWithHitCorridor(
    `slur-${slur.id}-start`,
    buildHalfDomePath(leanedStartX, startOpenX, startBaselineY, direction, true),
    slur.id,
    selected,
  ))

  // End piece: the mirror, open at the row's left edge, landing on the end note.
  const endRowLeftEdge = endRow.contentX
  const endBaselineY = sampledBaselineY(notesInRowSpan(endRow, partId, endRowLeftEdge, endNl.x), score, partId, direction, fontSize)
    ?? sampledBaselineY([endNl], score, partId, direction, fontSize)!
  const { endX: leanedEndX } = leanEndpoints(endRowLeftEdge, endNl.x, fontSize)
  const endOpenX = Math.min(endRowLeftEdge, leanedEndX - SPLIT_SEGMENT_MIN_WIDTH)
  elementsByPage[endRow.pageIndex].push(...renderArcWithHitCorridor(
    `slur-${slur.id}-end`,
    buildHalfDomePath(leanedEndX, endOpenX, endBaselineY, direction, false),
    slur.id,
    selected,
  ))

  // Interior rows (3+ row spans): the full dome, with its baseline sampled over the whole row.
  const rows = flattenRows(plan)
  for (let ri = startRow.rowIndex + 1; ri < endRow.rowIndex; ri++) {
    const interiorRow = rows.find((r) => r.rowIndex === ri)
    if (!interiorRow) continue
    const rightEdge = rowRightEdgeOf(interiorRow)
    const interiorBaselineY = sampledBaselineY(notesInRowSpan(interiorRow, partId, interiorRow.contentX, rightEdge), score, partId, direction, fontSize)
    // Part hidden in this row: no notes to sample, so use the part's row top.
    const anchorY = interiorBaselineY ?? interiorRow.partTops[partId] ?? interiorRow.y
    elementsByPage[interiorRow.pageIndex].push(...renderArcWithHitCorridor(
      `slur-${slur.id}-row${ri}`,
      buildArcPath(interiorRow.contentX, rightEdge, anchorY, Math.abs(rightEdge - interiorRow.contentX), direction),
      slur.id,
      selected,
    ))
  }
}
