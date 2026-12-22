// Print finishing (spec §3.20): a step after computeLayout, for the canvas and for print alike.
//
// - It moves and widens what computeLayout already placed. It never repacks, so turning a
//   setting on or off never moves a bar to another row or page.
// - Pure: the input plan is not changed.
import type { Score } from "@/src/model"
import { BAR_NUMBER_BOX_WIDTH } from "@/src/model"
import { activeMidBarBreaks } from "@/src/model/accessors"
import { footerOverhang } from "./header-renderer"
import { flattenRows, headerTempoLineHeight, type LayoutPlan, type MeasureLayout, type NoteLayout, type RowLayout, type ViewMode } from "./layout"

// Most space Fill page height may add between two rows. Tuned by eye on Mazmur 90 and the demo score.
export const PRINT_MAX_ROW_GAP_PX = 32

const WIDTH_EPSILON = 0.01

export function applyPrintFinishing(plan: LayoutPlan, score: Score, viewMode: ViewMode): LayoutPlan {
  const settings = score.displaySettings
  // Pageless view has no page bottom to fill to.
  const fillPageHeight = settings.fillPageHeight && viewMode === "page"
  if (!settings.stretchRows && !settings.alignBarlines && !settings.keyTempoOneLine && !fillPageHeight) return plan
  const rows = layoutColumns(freeLabelColumn(plan, score), plan, score)
  const headerShift = settings.keyTempoOneLine ? headerTempoLineHeight(score.displaySettings.fontSize) : 0
  const shifted = headerShift > 0 ? rows.map((row) => (row.pageIndex === 0 ? shiftRowY(row, -headerShift) : row)) : rows
  const filled = fillPageHeight ? fillPages(shifted, plan, footerOverhang(score.displaySettings.fontSize)) : shifted
  return {
    ...plan,
    headerHeight: plan.headerHeight - headerShift,
    pages: plan.pages.map((page) => ({ ...page, rows: filled.filter((row) => row.pageIndex === page.pageIndex) })),
  }
}

// ── Left edge ───────────────────────────────────────────────────────────────

// With no part labels and no verse numbers, the label column is empty: give it to the rows.
// Only when rows stretch, so that turning Stretch off leaves the left edge where it was.
function freeLabelColumn(plan: LayoutPlan, score: Score): RowLayout[] {
  const rows = flattenRows(plan)
  const { stretchRows, hidePartLabels, showVerseNumbers } = score.displaySettings
  if (!stretchRows || !hidePartLabels || showVerseNumbers) return rows
  const contentX = plan.marginsPx.left + (score.displaySettings.showBarNumbers ? BAR_NUMBER_BOX_WIDTH : 0)
  return rows.map((row) => {
    const shift = contentX - row.contentX
    return { ...row, contentX, measures: row.measures.map((measure) => moveMeasure(measure, measure.x + shift, measure.width)) }
  })
}

// ── Widths ──────────────────────────────────────────────────────────────────

// Lines up barlines inside each group of rows, then stretches rows to the right margin.
// A "column" is one measure layout: a bar, a piece of a split bar, or a collapsed block.
function layoutColumns(rows: RowLayout[], plan: LayoutPlan, score: Score): RowLayout[] {
  const { stretchRows, alignBarlines } = score.displaySettings
  const rightEdge = plan.canvasWidth - plan.marginsPx.right
  const groups = alignBarlines ? groupRows(rows, score) : rows.map((row) => [row])
  const lastRow = rows[rows.length - 1]

  return groups.flatMap((group) => {
    const available = rightEdge - group[0].contentX
    const shared = group[0].measures.map((_, column) => Math.max(...group.map((row) => row.measures[column].width)))
    // A group of one has nothing to line up. A group too wide for the page is not lined up.
    const aligned = group.length > 1 && sum(shared) <= available + WIDTH_EPSILON

    return group.map((row) => {
      const widths = aligned ? shared : row.measures.map((measure) => measure.width)
      const stretch = stretchRows && (aligned || row !== lastRow)
      const extra = stretch ? Math.max(0, available - sum(widths)) : 0
      const total = sum(widths)
      return resizeRow(row, widths.map((width) => width + (total > 0 ? extra * (width / total) : 0)))
    })
  })
}

// Neighbouring rows with the same column count, split at section boundaries.
function groupRows(rows: RowLayout[], score: Score): RowLayout[][] {
  const breaks = new Map(activeMidBarBreaks(score).map((midBarBreak) => [midBarBreak.measureIndex, midBarBreak]))

  const endsSection = (row: RowLayout): boolean => {
    const last = row.measures[row.measures.length - 1]
    if (last.piece?.role === "head") {
      const barline = breaks.get(last.measureIndex)?.barline ?? "none"
      return barline !== "none" && barline !== "normal"
    }
    const property = score.measureProperties[last.measureIndex + (last.collapsedCount ?? 1) - 1]
    return !!property && (property.barlineEnd !== "normal" || !!property.repeatEnd)
  }

  const startsSection = (row: RowLayout): boolean => {
    const first = row.measures[0]
    if (first.piece?.role === "tail") return false
    const property = score.measureProperties[first.measureIndex]
    return !!property && (!!property.repeatStart || !!property.keyChange || !!property.timeSignatureChange)
  }

  const groups: RowLayout[][] = []
  for (const row of rows) {
    const group = groups[groups.length - 1]
    const previous = group?.[group.length - 1]
    if (previous && previous.measures.length === row.measures.length && !endsSection(previous) && !startsSection(row)) group.push(row)
    else groups.push([row])
  }
  return groups
}

function resizeRow(row: RowLayout, widths: number[]): RowLayout {
  let x = row.contentX
  const measures = row.measures.map((measure, column) => {
    const moved = moveMeasure(measure, x, widths[column])
    x += widths[column]
    return moved
  })
  return { ...row, measures }
}

// Puts a measure at `x` with a new width. Extra width goes to the tick slots in proportion
// to their width; the bar's side pads stay as they are.
function moveMeasure(measure: MeasureLayout, x: number, width: number): MeasureLayout {
  const slotTotal = sum(measure.tickSlots.map((slot) => slot.width))
  const scale = slotTotal > 0 ? (slotTotal + width - measure.width) / slotTotal : 1
  let added = 0
  const tickSlots = measure.tickSlots.map((slot) => {
    const resized = { ...slot, x: slot.x + added, width: slot.width * scale }
    added += slot.width * (scale - 1)
    return resized
  })

  const slotByTick = new Map(tickSlots.map((slot) => [slot.tickOffset, slot]))
  const noteLayouts: Record<string, NoteLayout> = {}
  for (const [noteId, noteLayout] of Object.entries(measure.noteLayouts)) {
    const slot = slotByTick.get(noteLayout.tickOffset)
    noteLayouts[noteId] = slot
      ? { ...noteLayout, slotX: x + slot.x, slotWidth: slot.width, x: x + slot.x + slot.width / 2 }
      : noteLayout
  }
  return { ...measure, x, width, tickSlots, noteLayouts }
}

// ── Vertical ────────────────────────────────────────────────────────────────

// Moves a row down by `dy`. Every absolute y in RowLayout and NoteLayout must be listed here.
export function shiftRowY(row: RowLayout, dy: number): RowLayout {
  const move = (y: number) => y + dy
  const moveOptional = (y: number | null) => (y === null ? null : y + dy)
  const moveRecord = <K extends string | number>(record: Record<K, number>) =>
    Object.fromEntries(Object.entries(record).map(([key, y]) => [key, (y as number) + dy])) as Record<K, number>

  return {
    ...row,
    y: move(row.y),
    partTops: moveRecord(row.partTops),
    partContentTops: moveRecord(row.partContentTops),
    partBaselines: moveRecord(row.partBaselines),
    partLyricTops: Object.fromEntries(Object.entries(row.partLyricTops).map(([partId, verses]) => [partId, moveRecord(verses)])),
    partAnnotationTops: moveRecord(row.partAnnotationTops),
    systemAnnotationTop: moveOptional(row.systemAnnotationTop),
    voltaBandTop: moveOptional(row.voltaBandTop),
    rehearsalBandTop: moveOptional(row.rehearsalBandTop),
    labelBandTop: move(row.labelBandTop),
    chordBandTop: moveOptional(row.chordBandTop),
    chordCursorBaseline: move(row.chordCursorBaseline),
    barlineTop: move(row.barlineTop),
    bandStackTop: move(row.bandStackTop),
    barNumberBoxTop: move(row.barNumberBoxTop),
    rowContentBottom: move(row.rowContentBottom),
    measures: row.measures.map((measure) => ({
      ...measure,
      noteLayouts: Object.fromEntries(Object.entries(measure.noteLayouts).map(([noteId, noteLayout]) => [noteId, {
        ...noteLayout,
        y: move(noteLayout.y),
        topY: move(noteLayout.topY),
        lineYs: noteLayout.lineYs.map(move),
        bottomY: move(noteLayout.bottomY),
      }])),
    })),
  }
}

// Shares each page's leftover height equally between its rows, up to PRINT_MAX_ROW_GAP_PX.
// The last page never gets a larger gap than the page before it.
function fillPages(rows: RowLayout[], plan: LayoutPlan, footerClearance: number): RowLayout[] {
  let previousGap: number | null = null
  return plan.pages.flatMap((page) => {
    const pageRows = rows.filter((row) => row.pageIndex === page.pageIndex)
    if (pageRows.length < 2) return pageRows
    const last = pageRows[pageRows.length - 1]
    const leftover = page.y + page.height - plan.marginsPx.bottom - footerClearance - (last.y + last.height)
    let gap = Math.min(Math.max(0, leftover / (pageRows.length - 1)), PRINT_MAX_ROW_GAP_PX)
    if (previousGap !== null && page.pageIndex === plan.pages.length - 1) gap = Math.min(gap, previousGap)
    previousGap = gap
    return gap > 0 ? pageRows.map((row, index) => shiftRowY(row, gap * index)) : pageRows
  })
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}
