import type { Score, Volta } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"
import { flattenRows } from "./layout"
import { voltaHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// Pure pass (v31) — draws 1st/2nd-ending brackets from Score.voltas. A range crossing a row
// or page boundary splits into one segment per row it touches; every segment (not just the
// volta's true start/end) closes with a downward hook at both ends (spec: repeat-structure
// "Every volta bracket closes with an end hook" / "SHALL NOT vary the end hook").

const VOLTA_STROKE_COLOR = "#1a1a1a"
const VOLTA_SELECTED_COLOR = "rgba(59, 130, 246, 0.9)"
const VOLTA_STROKE_WIDTH = 1
const VOLTA_HIT_CORRIDOR_WIDTH = 6 // px — matches the slur-arc treatment
const VOLTA_HOOK_HEIGHT = 6 // px the end hooks drop below the bracket line
const VOLTA_TEXT_GAP = 3 // px between the bracket line and the text baseline above it
const VOLTA_TEXT_FONT_SCALE = 0.75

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
  showText: boolean,
  selected: boolean,
  fontSize: number,
): React.ReactElement[] {
  const lineY = row.voltaBandTop ?? row.barNumberBoxBottom
  const hitValue = voltaHitValue(volta.id)
  const d = `M ${x1} ${lineY + VOLTA_HOOK_HEIGHT} L ${x1} ${lineY} L ${x2} ${lineY} L ${x2} ${lineY + VOLTA_HOOK_HEIGHT}`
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
        x={x1 + 4} y={lineY - VOLTA_TEXT_GAP}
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
    let firstSegmentDrawn = false
    for (const row of rows) {
      const range = rowSegmentXRange(row.measures, volta.startIndex, volta.endIndex)
      if (!range) continue
      const showText = !firstSegmentDrawn
      firstSegmentDrawn = true
      elements[row.pageIndex].push(...renderSegment(volta, row, range.x1, range.x2, showText, selected, fontSize))
    }
  }

  return elements
}
