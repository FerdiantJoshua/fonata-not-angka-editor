import type { Score } from "@/src/model"
import { BAR_NUMBER_BOX_WIDTH, BAR_NUMBER_BOX_HEIGHT_EXTRA, SCORE_FONT } from "@/src/model"
import { displayBarNumber } from "@/src/model/accessors"
import type { LayoutPlan, MeasureLayout, RowLayout } from "./layout"
import { flattenRows } from "./layout"
import { lineBreakHitValue, pageBreakHitValue, barlineHitValue } from "./hit-testing"
import { resolveBoundaryGlyph, type BoundaryLeft, type BoundaryRight, type BoundaryPosition, type GlyphPart } from "./barline-glyphs"

// ── Module constants ─────────────────────────────────────────────────────────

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

const THICK_STROKE_WIDTH = 3 // shared by final/heavy/double-heavy barlines and repeat marks (v31)
const REPETITION_COUNT_FONT_SCALE = 0.7
const REPETITION_COUNT_GAP = 2 // px above the boundary's y1 (or the volta band top, if present)
// On a volta row the label shares a line with the volta text, which starts at a barline.
// So the label sits just left of its barline (right-aligned), not centred on it.
const REPETITION_COUNT_VOLTA_X_GAP = 3

// Draws the GlyphPart[] a boundary resolves to (barline-glyphs.ts) at absolute x, spanning y1..y2.
function drawGlyphParts(parts: GlyphPart[], x: number, y1: number, y2: number, key: string): React.ReactElement[] {
  const els: React.ReactElement[] = []
  const mid = (y1 + y2) / 2
  let dotIndex = 0

  for (const part of parts) {
    switch (part.kind) {
      case "thin":
        els.push(
          <line key={`${key}-thin-${part.dx}`} x1={x + part.dx} y1={y1} x2={x + part.dx} y2={y2}
            stroke="#1a1a1a" strokeWidth={1} />
        )
        break
      case "thick":
        els.push(
          <line key={`${key}-thick-${part.dx}`} x1={x + part.dx} y1={y1} x2={x + part.dx} y2={y2}
            stroke="#1a1a1a" strokeWidth={THICK_STROKE_WIDTH} />
        )
        break
      case "dots":
        els.push(
          <circle key={`${key}-dot-${dotIndex}-a`} cx={x + part.dx} cy={mid - REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />,
          <circle key={`${key}-dot-${dotIndex}-b`} cx={x + part.dx} cy={mid + REPEAT_DOT_OFFSET_Y} r={REPEAT_DOT_RADIUS} fill="#1a1a1a" />
        )
        dotIndex++
        break
    }
  }

  return els
}

function drawBarNumberBox(
  row: RowLayout,
  firstMeasure: MeasureLayout,
  score: Score,
  key: string,
): React.ReactElement[] {
  const ds = score.displaySettings
  const barNum = displayBarNumber(score, firstMeasure.measureIndex)
  const boxX = row.contentX - BAR_NUMBER_BOX_WIDTH
  const boxY = row.barNumberBoxTop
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
    for (let i = 0; i < row.partOrder.length; i++) {
      const partId = row.partOrder[i]
      const key = `${partId}:${measure.measureIndex}`
      if (!plan.invalidMeasures.has(key)) continue
      const top = row.partContentTops[partId]
      if (top === undefined) continue
      const nextPartId = row.partOrder[i + 1]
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

  for (const partId of row.partOrder) {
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

// A collapsed block's boundary uses its LAST underlying measure on the left, and (for the next
// block) its FIRST underlying measure on the right — so a repeat glyph adjacent to a collapsed
// block resolves against the correct real measure, not the block's synthetic layout entry.
function lastUnderlyingIndex(m: MeasureLayout): number {
  return m.isCollapsedBlock ? m.measureIndex + (m.collapsedCount ?? 1) - 1 : m.measureIndex
}
function firstUnderlyingIndex(m: MeasureLayout): number {
  return m.measureIndex
}

function drawRepetitionCountLabel(
  row: RowLayout,
  x: number,
  count: number,
  ds: Score["displaySettings"],
  key: string,
): React.ReactElement {
  const y = (row.voltaBandTop ?? row.labelBandTop) + ds.fontSize * REPETITION_COUNT_FONT_SCALE - REPETITION_COUNT_GAP
  const onVoltaRow = row.voltaBandTop !== null
  return (
    <text
      key={key}
      x={onVoltaRow ? x - REPETITION_COUNT_VOLTA_X_GAP : x} y={y}
      textAnchor={onVoltaRow ? "end" : "middle"}
      fontFamily={SCORE_FONT}
      fontSize={ds.fontSize * REPETITION_COUNT_FONT_SCALE}
      fill="#1a1a1a"
    >
      {count}x
    </text>
  )
}

export function renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  const ds = score.displaySettings

  for (const row of flattenRows(plan)) {
    const pageElements = elements[row.pageIndex]
    const y1 = rowTop(row)
    const y2 = rowBottom(row)
    const measures = row.measures

    // computeLayout (Pass 1) already reclaims this width when off — skipping the
    // draw here never leaves an empty gutter.
    if (ds.showBarNumbers && measures.length > 0) {
      pageElements.push(
        ...drawBarNumberBox(row, measures[0], score, `barnum-r${row.rowIndex}`)
      )
    }

    // Boundary iteration (v31): a row of N measures has N+1 boundaries — one before the first
    // measure (rowStart), one after each measure (mid, or rowEnd for the last) — so a boundary
    // can see the measures on BOTH sides, which is what lets repeatEnd+repeatStart merge into a
    // single combined glyph and split correctly across a row break. rowStart absorbs what used
    // to be a hardcoded row-opening line.
    for (let b = 0; b <= measures.length; b++) {
      const position: BoundaryPosition = b === 0 ? "rowStart" : b === measures.length ? "rowEnd" : "mid"
      const x = b === 0
        ? measures[0].x
        : b === measures.length
          ? measures[measures.length - 1].x + measures[measures.length - 1].width
          : measures[b].x

      const leftIndex = b === 0 ? null : lastUnderlyingIndex(measures[b - 1])
      const rightIndex = b === measures.length ? null : firstUnderlyingIndex(measures[b])
      const leftProperty = leftIndex !== null ? score.measureProperties[leftIndex] : undefined
      const rightProperty = rightIndex !== null ? score.measureProperties[rightIndex] : undefined

      const left: BoundaryLeft | null = leftProperty
        ? { barlineEnd: leftProperty.barlineEnd, repeatEnd: leftProperty.repeatEnd }
        : null
      const right: BoundaryRight | null = rightProperty ? { repeatStart: rightProperty.repeatStart } : null

      const glyph = resolveBoundaryGlyph(left, right, position, row.rowIndex === 0)
      const boundaryKey = `bnd-r${row.rowIndex}-b${b}`
      pageElements.push(...drawGlyphParts(glyph, x, y1, y2, boundaryKey))

      // Hit corridor for every boundary except rowStart — reproduces the pre-v31 behavior
      // where only trailing edges were clickable and the row-opening line had none.
      if (position !== "rowStart" && leftIndex !== null) {
        pageElements.push(
          <rect
            key={`${boundaryKey}-hit`}
            x={x - BARLINE_HIT_CORRIDOR_WIDTH / 2}
            y={y1}
            width={BARLINE_HIT_CORRIDOR_WIDTH}
            height={y2 - y1}
            fill="transparent"
            data-hit={barlineHitValue(leftIndex)}
            style={{ cursor: "pointer" }}
          />
        )
      }

      // repeatEnd's count is drawn wherever its close mark actually renders — never at
      // rowStart, since a boundary split by a row break already drew it at the prior row's end.
      if (position !== "rowStart" && leftProperty?.repeatEnd && leftProperty.repetitionCount !== null) {
        pageElements.push(drawRepetitionCountLabel(row, x, leftProperty.repetitionCount, ds, `${boundaryKey}-count`))
      }
    }

    // Collapsed-block bars and invalid-measure borders are per-measure, not per-boundary —
    // kept in their own row-measure loop so only boundary drawing changed above.
    for (const measure of measures) {
      if (measure.isCollapsedBlock) {
        pageElements.push(...drawCollapsedBlock(plan, row, measure, ds))
      }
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
