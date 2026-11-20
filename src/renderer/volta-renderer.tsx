import type { Score, Volta } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"
import { flattenRows, voltaLineOffset, VOLTA_HOOK_HEIGHT, VOLTA_TEXT_GAP, VOLTA_TEXT_FONT_SCALE } from "./layout"
import { voltaHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// Pure pass (v31): draws 1st/2nd-ending brackets from Score.voltas.
// - One segment per row the volta touches.
// - Hooks only at the true ends: left on the first segment, right on the last.
//   A row-break edge stays open.
// - Hooks reach down to just above the row's barline top, covering the bands under the volta.

const VOLTA_STROKE_COLOR = "#1a1a1a"
const VOLTA_SELECTED_COLOR = "rgba(30, 138, 94, 0.9)"
const VOLTA_STROKE_WIDTH = 1
const VOLTA_HIT_CORRIDOR_WIDTH = 6 // px — matches the slur-arc treatment
const VOLTA_TEXT_X_INSET = 4 // px from the segment's left edge to the text
const VOLTA_BARLINE_GAP = 4 // px a hook stops above the barline top (else hook + barline read as one line)

function lastUnderlyingIndex(m: MeasureLayout): number {
  return m.isCollapsedBlock ? m.measureIndex + (m.collapsedCount ?? 1) - 1 : m.measureIndex
}

// The portion of `measures` whose underlying index range intersects [startIndex, endIndex],
// as an x-span from the first touched measure's left edge to the last touched measure's right edge.
function rowSegmentXRange(measures: MeasureLayout[], startIndex: number, endIndex: number): { x1: number; x2: number } | null {
  let x1: number | null = null
  let x2: number | null = null
  for (const m of measures) {
    const first = m.measureIndex
    const last = lastUnderlyingIndex(m)
    if (last < startIndex || first > endIndex) continue
    if (x1 === null) x1 = m.x
    x2 = m.x + m.width
  }
  if (x1 === null || x2 === null) return null
  return { x1, x2 }
}

function renderSegment(
  volta: Volta,
  row: RowLayout,
  x1: number,
  x2: number,
  isFirstSegment: boolean,
  isLastSegment: boolean,
  selected: boolean,
  fontSize: number,
): React.ReactElement[] {
  const lineY = (row.voltaBandTop ?? row.labelBandTop) + voltaLineOffset(fontSize)
  const hookBottomY = Math.max(lineY + VOLTA_HOOK_HEIGHT, row.barlineTop - VOLTA_BARLINE_GAP)
  const showText = isFirstSegment
  const hitValue = voltaHitValue(volta.id)
  const leftEdge = isFirstSegment ? `M ${x1} ${hookBottomY} L ${x1} ${lineY}` : `M ${x1} ${lineY}`
  const rightEdge = isLastSegment ? ` L ${x2} ${hookBottomY}` : ""
  const d = `${leftEdge} L ${x2} ${lineY}${rightEdge}`
  const stroke = selected ? VOLTA_SELECTED_COLOR : VOLTA_STROKE_COLOR

  const elements: React.ReactElement[] = [
    <path
      key={`volta-${volta.id}-r${row.rowIndex}-hit`}
      d={d} fill="none" stroke="transparent" strokeWidth={VOLTA_HIT_CORRIDOR_WIDTH}
      data-hit={hitValue} style={{ cursor: "pointer" }}
    />,
    <path
      key={`volta-${volta.id}-r${row.rowIndex}`}
      d={d} fill="none" stroke={stroke} strokeWidth={selected ? VOLTA_STROKE_WIDTH + 0.5 : VOLTA_STROKE_WIDTH}
      data-hit={hitValue} style={{ cursor: "pointer" }}
    />,
  ]

  if (showText) {
    elements.push(
      <text
        key={`volta-${volta.id}-r${row.rowIndex}-text`}
        x={x1 + VOLTA_TEXT_X_INSET} y={lineY - VOLTA_TEXT_GAP}
        fontFamily={SCORE_FONT}
        fontSize={fontSize * VOLTA_TEXT_FONT_SCALE}
        fill={stroke}
        data-hit={hitValue}
        style={{ cursor: "pointer" }}
      >
        {volta.text}
      </text>
    )
  }

  return elements
}

export function renderVoltas(
  plan: LayoutPlan,
  score: Score,
  editorState?: Pick<EditorState, "selectedVoltaId">,
): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  if (score.voltas.length === 0) return elements

  const fontSize = score.displaySettings.fontSize
  const rows = flattenRows(plan)

  for (const volta of score.voltas) {
    const selected = editorState?.selectedVoltaId === volta.id
    const segments = rows.flatMap((row) => {
      const range = rowSegmentXRange(row.measures, volta.startIndex, volta.endIndex)
      return range ? [{ row, range }] : []
    })
    segments.forEach(({ row, range }, index) => {
      const isFirst = index === 0
      const isLast = index === segments.length - 1
      elements[row.pageIndex].push(...renderSegment(volta, row, range.x1, range.x2, isFirst, isLast, selected, fontSize))
    })
  }

  return elements
}
