import type { Score } from "@/src/model"
import { BAR_NUMBER_BOX_WIDTH, SCORE_FONT } from "@/src/model"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"

function rowTop(row: RowLayout, partOrder: string[]): number {
  const firstPartId = partOrder[0]
  return firstPartId !== undefined ? (row.partTops[firstPartId] ?? row.y) : row.y
}

function rowBottom(
  row: RowLayout,
  partOrder: string[],
  voiceRowHeight: number,
): number {
  const lastId = partOrder[partOrder.length - 1]
  if (!lastId) return row.y + voiceRowHeight
  const top = row.partTops[lastId] ?? row.y
  return top + voiceRowHeight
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
        <line key={`${key}-a`} x1={x - 2} y1={y1} x2={x - 2} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />,
        <line key={`${key}-b`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />
      )
      break

    case "final":
      els.push(
        <line key={`${key}-thin`} x1={x - 4} y1={y1} x2={x - 4} y2={y2}
          stroke="#1a1a1a" strokeWidth={1} />,
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={3} />
      )
      break

    case "repeatOpen":
      // thick | . .
      els.push(
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1.5} />,
        <circle key={`${key}-d1`} cx={x + 5} cy={mid - 4} r={1.5} fill="#1a1a1a" />,
        <circle key={`${key}-d2`} cx={x + 5} cy={mid + 4} r={1.5} fill="#1a1a1a" />
      )
      break

    case "repeatClose":
      // . . |thick
      els.push(
        <circle key={`${key}-d1`} cx={x - 5} cy={mid - 4} r={1.5} fill="#1a1a1a" />,
        <circle key={`${key}-d2`} cx={x - 5} cy={mid + 4} r={1.5} fill="#1a1a1a" />,
        <line key={`${key}-thick`} x1={x} y1={y1} x2={x} y2={y2}
          stroke="#1a1a1a" strokeWidth={1.5} />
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
  const boxY = row.y + 2
  const boxW = BAR_NUMBER_BOX_WIDTH - 2
  const boxH = ds.fontSize + 4

  return [
    <rect
      key={`${key}-rect`}
      x={boxX} y={boxY}
      width={boxW} height={boxH}
      fill="none" stroke="#1a1a1a" strokeWidth={0.5}
    />,
    <text
      key={`${key}-num`}
      x={boxX + boxW / 2} y={boxY + boxH / 2 + 1}
      textAnchor="middle" dominantBaseline="middle"
      fontFamily={SCORE_FONT}
      fontSize={ds.fontSize * 0.65}
      fill="#1a1a1a"
    >
      {barNum}
    </text>,
  ]
}

export function renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[] {
  const elements: React.ReactElement[] = []
  const ds = score.displaySettings
  const partOrder = plan.partOrder

  for (const row of plan.rows) {
    const y1 = rowTop(row, partOrder)
    const y2 = rowBottom(row, partOrder, ds.voiceRowHeight)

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
  }

  return elements
}
