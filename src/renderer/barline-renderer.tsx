import type { Score } from "@/src/model"
import { BAR_NUMBER_BOX_WIDTH, BAR_NUMBER_BOX_HEIGHT_EXTRA, BAR_NUMBER_BOX_TOP_MARGIN, SCORE_FONT } from "@/src/model"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"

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
const INVALID_MEASURE_COLOR = "#f59e0b"     // orange — measure duration validation flag (M6)
const INVALID_MEASURE_STROKE_WIDTH = 1.5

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

// Stroke-only orange rectangle over each flagged (part, measure) region (M6 §3.14).
// Purely a visual flag — never affects layout geometry.
function drawInvalidMeasureBorders(plan: LayoutPlan, row: RowLayout): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  for (const measure of row.measures) {
    for (let i = 0; i < plan.partOrder.length; i++) {
      const partId = plan.partOrder[i]
      const key = `${partId}:${measure.measureIndex}`
      if (!plan.invalidMeasures.has(key)) continue
      // partContentTops excludes the bar-number box row + system annotation band for
      // the first part, so the flag hugs the part's own content.
      const top = row.partContentTops[partId]
      if (top === undefined) continue
      const nextPartId = plan.partOrder[i + 1]
      const bottom = nextPartId !== undefined ? row.partTops[nextPartId] : row.rowContentBottom
      elements.push(
        <rect
          key={`invalid-${key}-r${row.rowIndex}`}
          x={measure.x} y={top}
          width={measure.width} height={bottom - top}
          fill="none" stroke={INVALID_MEASURE_COLOR} strokeWidth={INVALID_MEASURE_STROKE_WIDTH}
        />
      )
    }
  }
  return elements
}

export function renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings

  for (const row of plan.rows) {
    const y1 = rowTop(row)
    const y2 = rowBottom(row)

    // Bar number box at start of row
    if (row.measures.length > 0) {
      elements.push(
        ...drawBarNumberBox(row, row.measures[0], ds, `barnum-r${row.rowIndex}`)
      )
    }

    // Barlines for each measure (at the right edge)
    for (const measure of row.measures) {
      const scoreMeasure = score.parts[0]?.measures[measure.measureIndex]
      if (!scoreMeasure) continue

      const x = measure.x + measure.width
      const barlineKey = `bar-m${measure.measureIndex}`

      elements.push(
        ...drawBarline(x, y1, y2, scoreMeasure.barlineEnd, barlineKey)
      )
    }

    // Left edge line at start of row (single thin line)
    if (row.measures.length > 0) {
      const firstMeasure = row.measures[0]
      elements.push(
        <line
          key={`left-r${row.rowIndex}`}
          x1={firstMeasure.x} y1={y1}
          x2={firstMeasure.x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1}
        />
      )
    }

    elements.push(...drawInvalidMeasureBorders(plan, row))
  }

  return elements
}
