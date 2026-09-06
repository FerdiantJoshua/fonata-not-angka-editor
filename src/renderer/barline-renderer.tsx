import type { Score } from "@/src/model"
import { BAR_NUMBER_BOX_WIDTH, BAR_NUMBER_BOX_HEIGHT_EXTRA, BAR_NUMBER_BOX_TOP_MARGIN, SCORE_FONT } from "@/src/model"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"
import { flattenRows } from "./layout"
import { lineBreakHitValue, pageBreakHitValue, barlineHitValue } from "./hit-testing"

// ── Module constants ─────────────────────────────────────────────────────────

const DOUBLE_BAR_GAP = 2             // px between the two lines of a double barline
const FINAL_BAR_THIN_OFFSET = 4      // px left offset of the thin line from barline x
const FINAL_BAR_THICK_WIDTH = 3
const REPEAT_BAR_STROKE_WIDTH = 1.5
const REPEAT_DOT_OFFSET_X = 5       // px dots sit away from the repeat barline
const REPEAT_DOT_OFFSET_Y = 4       // px dots offset above/below the barline midpoint
const REPEAT_DOT_RADIUS = 1.5
const BAR_NUM_BOX_INNER_SHRINK = 2  // px narrower than BAR_NUMBER_BOX_WIDTH (visual margin)
const BAR_NUM_BOX_STROKE = 0.5
const BAR_NUM_TEXT_Y_NUDGE = 1      // px vertical nudge for bar number text centering
const BAR_NUM_FONT_SCALE = 0.65
const INVALID_MEASURE_COLOR = "#f59e0b"     // orange — measure duration validation flag
const INVALID_MEASURE_STROKE_WIDTH = 1.5
const COLLAPSED_BAR_STROKE_WIDTH = 3        // px — thick bar drawn per part band inside a block
const COLLAPSED_BAR_INSET = 12               // px inset of the thick bar from the block's edges
const COLLAPSED_COUNT_LABEL_GAP = 4         // px gap between the count label and the top part's content
const COLLAPSED_COUNT_FONT_SCALE = 1
const LINE_BREAK_MARKER_FONT_SCALE = 0.9    // ↵ glyph size relative to score fontSize
const LINE_BREAK_MARKER_Y_SCALE = 0.75      // marker vertical position, fraction of fontSize below row top
const BARLINE_HIT_CORRIDOR_WIDTH = 6        // px — matches SLUR_HIT_CORRIDOR_WIDTH; a barline is a 1px line

function rowTop(row: RowLayout): number {
  return row.barlineTop
}

function rowBottom(row: RowLayout): number {
  return row.rowContentBottom
}

function drawBarline(
  x: number,
  y1: number,
  y2: number,
  type: string,
  key: string,
): React.ReactElement[] {
  const els: React.ReactElement[] = []
  const mid = (y1 + y2) / 2

  switch (type) {
    case "normal":
      els.push(
        <line key={key} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />
      )
      break

    case "double":
      els.push(
        <line key={`${key}-a`} x1={x - DOUBLE_BAR_GAP} y1={y1} x2={x - DOUBLE_BAR_GAP} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />,
        <line key={`${key}-b`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />
      )
      break

    case "final":
      els.push(
        <line key={`${key}-thin`} x1={x - FINAL_BAR_THIN_OFFSET} y1={y1} x2={x - FINAL_BAR_THIN_OFFSET} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />,
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={FINAL_BAR_THICK_WIDTH} />
      )
      break

    case "repeatOpen":
      // thick | . .
      els.push(
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={REPEAT_BAR_STROKE_WIDTH} />,
        <circle key={`${key}-d1`} cx={x + REPEAT_DOT_OFFSET_X} cy={mid - REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />,
        <circle key={`${key}-d2`} cx={x + REPEAT_DOT_OFFSET_X} cy={mid + REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />
      )
      break

    case "repeatClose":
      // . . |thick
      els.push(
        <circle key={`${key}-d1`} cx={x - REPEAT_DOT_OFFSET_X} cy={mid - REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />,
        <circle key={`${key}-d2`} cx={x - REPEAT_DOT_OFFSET_X} cy={mid + REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />,
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={REPEAT_BAR_STROKE_WIDTH} />
      )
      break

    default:
      els.push(
        <line key={key} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />
      )
  }

  return els
}

function drawBarNumberBox(
  row: RowLayout,
  firstMeasure: MeasureLayout,
  ds: Score["displaySettings"],
  key: string,
): React.ReactElement[] {
  const barNum = firstMeasure.measureIndex + 1
  const boxX = row.contentX - BAR_NUMBER_BOX_WIDTH
  const boxY = row.y + BAR_NUMBER_BOX_TOP_MARGIN
  const boxW = BAR_NUMBER_BOX_WIDTH - BAR_NUM_BOX_INNER_SHRINK
  const boxH = ds.fontSize + BAR_NUMBER_BOX_HEIGHT_EXTRA

  return [
    <rect
      key={`${key}-rect`}
      x={boxX} y={boxY}
      width={boxW} height={boxH}
      fill="none" stroke="#1a1a1a" strokeWidth={BAR_NUM_BOX_STROKE}
    />,
    <text
      key={`${key}-num`}
      x={boxX + boxW / 2} y={boxY + boxH / 2 + BAR_NUM_TEXT_Y_NUDGE}
      textAnchor="middle" dominantBaseline="middle"
      fontFamily={SCORE_FONT}
      fontSize={ds.fontSize * BAR_NUM_FONT_SCALE}
      fill="#1a1a1a"
    >
      {barNum}
    </text>,
  ]
}

// Purely a visual flag — never affects layout geometry.
function drawInvalidMeasureBorders(plan: LayoutPlan, row: RowLayout): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  for (const measure of row.measures) {
    for (let i = 0; i < plan.partOrder.length; i++) {
      const partId = plan.partOrder[i]
      const key = `${partId}:${measure.measureIndex}`
      if (!plan.invalidMeasures.has(key)) continue
      const top = row.partContentTops[partId]
      if (top === undefined) continue
      const nextPartId = plan.partOrder[i + 1]
      const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
      elements.push(
        <rect
          key={`invalid-${key}-r${row.rowIndex}`}
          className="screen-only"
          x={measure.x} y={top}
          width={measure.width} height={bottom - top}
          fill="none" stroke={INVALID_MEASURE_COLOR} strokeWidth={INVALID_MEASURE_STROKE_WIDTH}
        />
      )
    }
  }
  return elements
}

// No note/lyric/annotation content renders inside — the layout plan guarantees empty tickSlots/noteLayouts here.
function drawCollapsedBlock(
  plan: LayoutPlan,
  row: RowLayout,
  measure: MeasureLayout,
  ds: Score["displaySettings"],
): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const x1 = measure.x + COLLAPSED_BAR_INSET
  const x2 = measure.x + measure.width - COLLAPSED_BAR_INSET

  for (const partId of plan.partOrder) {
    const baseline = row.partBaselines[partId]
    if (baseline === undefined) continue
    const y = baseline - ds.fontSize * 0.15
    elements.push(
      <line
        key={`collapsed-bar-${partId}-m${measure.measureIndex}`}
        x1={x1} y1={y} x2={x2} y2={y}
        stroke="#1a1a1a" strokeWidth={COLLAPSED_BAR_STROKE_WIDTH} strokeLinecap="round"
      />,
      <text
        key={`collapsed-count-${partId}-m${measure.measureIndex}`}
        x={(x1 + x2) / 2} y={y-COLLAPSED_COUNT_LABEL_GAP}
        textAnchor="middle"
        fontFamily={SCORE_FONT}
        fontSize={ds.fontSize * COLLAPSED_COUNT_FONT_SCALE}
        fill="#1a1a1a"
      >
        {measure.collapsedCount} bars
      </text>
    )
  }

  return elements
}

// Storage means "measure S starts a new row," but the UI reads "break after bar N" — so the marker
// draws at the right edge of the measure-layout entry containing S−1, while data-hit keeps storing S.
// Shared by line-break and page-break markers — only breakSet/hitValue/glyph differ.
function drawBreakMarkers(
  plan: LayoutPlan,
  breakSet: Set<number>,
  ds: Score["displaySettings"],
  glyph: string,
  keyPrefix: string,
  hitValue: (stored: number) => string,
  elementsByPage: React.ReactElement[][],
  yScale: number,
): void {
  if (breakSet.size === 0) return

  for (const row of flattenRows(plan)) {
    for (const measure of row.measures) {
      const count = measure.isCollapsedBlock ? (measure.collapsedCount ?? 1) : 1
      let matchedStored = -1
      for (let i = 0; i < count; i++) {
        // S − 1 = measure.measureIndex + i  ⇒  S = measure.measureIndex + i + 1
        const stored = measure.measureIndex + i + 1
        if (breakSet.has(stored)) { matchedStored = stored; break }
      }
      if (matchedStored < 0) continue
      elementsByPage[row.pageIndex].push(
        <text
          key={`${keyPrefix}-m${measure.measureIndex}`}
          className="screen-only"
          x={measure.x + measure.width - 2}
          y={row.y + ds.fontSize * yScale}
          textAnchor="end"
          fontSize={ds.fontSize * LINE_BREAK_MARKER_FONT_SCALE}
          fill="#6b7280"
          data-hit={hitValue(matchedStored)}
          style={{ cursor: "pointer" }}
        >
          {glyph}
        </text>
      )
    }
  }
}

export function renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const ds = score.displaySettings

  for (const row of flattenRows(plan)) {
    const pageElements = elements[row.pageIndex]
    const y1 = rowTop(row)
    const y2 = rowBottom(row)

    // computeLayout (Pass 1) already reclaims this width when off — skipping the
    // draw here never leaves an empty gutter.
    if (ds.showBarNumbers && row.measures.length > 0) {
      pageElements.push(
        ...drawBarNumberBox(row, row.measures[0], ds, `barnum-r${row.rowIndex}`)
      )
    }

    // Barlines for each measure (at the right edge)
    for (const measure of row.measures) {
      // A collapsed block's end barline reflects the last underlying measure (e.g. "final" at score end).
      const barlineMeasureIndex = measure.isCollapsedBlock
        ? measure.measureIndex + (measure.collapsedCount ?? 1) - 1
        : measure.measureIndex
      const measureProperty = score.measureProperties[barlineMeasureIndex]
      if (!measureProperty) continue

      const x = measure.x + measure.width
      const barlineKey = `bar-m${measure.measureIndex}`

      pageElements.push(
        ...drawBarline(x, y1, y2, measureProperty.barlineEnd, barlineKey)
      )

      // Invisible hit corridor, resolving to the measure on the barline's LEFT.
      pageElements.push(
        <rect
          key={`${barlineKey}-hit`}
          x={x - BARLINE_HIT_CORRIDOR_WIDTH / 2}
          y={y1}
          width={BARLINE_HIT_CORRIDOR_WIDTH}
          height={y2 - y1}
          fill="transparent"
          data-hit={barlineHitValue(barlineMeasureIndex)}
          style={{ cursor: "pointer" }}
        />
      )

      if (measure.isCollapsedBlock) {
        pageElements.push(...drawCollapsedBlock(plan, row, measure, ds))
      }
    }

    // Left edge line at start of row (single thin line)
    if (row.measures.length > 0) {
      const firstMeasure = row.measures[0]
      pageElements.push(
        <line
          key={`left-r${row.rowIndex}`}
          x1={firstMeasure.x} y1={y1}
          x2={firstMeasure.x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1}
        />
      )
    }

    pageElements.push(...drawInvalidMeasureBorders(plan, row))
  }

  drawBreakMarkers(plan, new Set(score.lineBreaks), ds, "↵", "linebreak", lineBreakHitValue, elements, LINE_BREAK_MARKER_Y_SCALE)
  // lineBreaks and pageBreaks are independent arrays (score-data-model delta) — a page break
  // doesn't write to lineBreaks — but a user can still set both on the same measure, so the
  // page-break marker is offset one line lower to avoid overlapping the line-break marker.
  drawBreakMarkers(plan, new Set(score.pageBreaks), ds, "⤓", "pagebreak", pageBreakHitValue, elements, LINE_BREAK_MARKER_Y_SCALE + LINE_BREAK_MARKER_FONT_SCALE)

  return elements
}
