import type { Score, ChordSymbol } from "@/src/model"
import { SCORE_FONT } from "@/src/model"
import { chordTicksPerLayoutTick, compareChordPositions, type ChordPosition } from "@/src/model/accessors"
import type { LayoutPlan, MeasureLayout, RowLayout, TickSlot } from "./layout"
import { flattenRows, chordSlotAt, chordTextX, CHORD_FONT_SCALE } from "./layout"
import { formatChordText } from "./chord-text"
import { chordHitValue } from "./hit-testing"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Pass 12: chords ──────────────────────────────────────────────────────────
// Draws Score.chords once per row, above the row's first shown part, on RowLayout.chordBandTop.
// In Chord Mode it also draws three overlays. They are screen-only and reserve no height:
//   1. the cursor box on the chord cursor's slot,
//   2. the draft text (in place of the stored chord) with a caret at its end,
//   3. the range highlight from chordSelectionAnchor to the cursor.
// In a row with no chord band the overlays use RowLayout.chordCursorBaseline, so entering
// Chord Mode never changes row geometry.

const CHORD_TEXT_FILL = "#1a1a1a"
const CHORD_CURSOR_STROKE = "rgba(30, 138, 94, 0.9)"     // same emerald as the note cursor
const CHORD_CURSOR_FILL = "rgba(30, 138, 94, 0.10)"
const CHORD_SELECTION_FILL = "rgba(30, 138, 94, 0.18)"   // same tint as the lyric range highlight
const CHORD_CURSOR_RADIUS = 2
const CHORD_CURSOR_MIN_WIDTH = 14    // px — cursor box width on an empty slot
const CHORD_CURSOR_PAD_X = 2         // px — cursor box reaches this far left / right of the text
const CHORD_BOX_PAD_BOTTOM = 3       // px — cursor / highlight box reaches below the baseline
const CARET_WIDTH = 1
const CARET_GAP = 1                  // px between the draft text and the caret

type ChordEditorState = Pick<EditorState, "mode" | "cursorPosition" | "chordTickOffset" | "chordDraft" | "chordSelectionAnchor">

// ── Cached canvas text measurement (same font the layout measures chord widths with) ──
const measureCache = new Map<string, number>()
function measureText(text: string, fontSize: number): number {
  if (text === "") return 0
  const key = `${fontSize}:${text}`
  const cached = measureCache.get(key)
  if (cached !== undefined) return cached
  let width = text.length * fontSize * 0.55  // fallback estimate (no canvas, e.g. in tests)
  try {
    const context = document.createElement("canvas").getContext("2d")
    if (context) {
      context.font = `${fontSize}px ${SCORE_FONT}`
      width = context.measureText(text).width
    }
  } catch {
    // fall through to the estimate
  }
  measureCache.set(key, width)
  return width
}

function drawnTextWidth(text: string, fontSize: number): number {
  return formatChordText(text).reduce((width, run) => width + measureText(run.text, fontSize), 0)
}

// One <text> with a <tspan> per run, so flat / sharp signs replace b / # only on screen and paper.
function chordTextElement(
  key: string,
  text: string,
  x: number,
  baseline: number,
  fontSize: number,
  extra: { className?: string; hit?: string },
): React.ReactElement {
  return (
    <text
      key={key}
      className={extra.className}
      x={x}
      y={baseline}
      textAnchor="start"
      dominantBaseline="auto"
      fontFamily={SCORE_FONT}
      fontSize={fontSize}
      fontStyle="normal"
      fontWeight="normal"
      fill={CHORD_TEXT_FILL}
      data-hit={extra.hit}
      style={extra.hit ? { cursor: "pointer" } : undefined}
      pointerEvents={extra.hit ? undefined : "none"}
    >
      {formatChordText(text).map((run, runIndex) => (
        <tspan key={runIndex}>{run.text}</tspan>
      ))}
    </text>
  )
}

function slotCentreX(measure: MeasureLayout, slot: TickSlot): number {
  return measure.x + slot.x + slot.width / 2
}

export function renderChords(plan: LayoutPlan, score: Score, editorState: ChordEditorState): React.ReactElement[][] {
  const elements: React.ReactElement[][] = plan.pages.map(() => [])
  if (!score.displaySettings.showChords) return elements

  const scoreFontSize = score.displaySettings.fontSize
  const fontSize = scoreFontSize * CHORD_FONT_SCALE

  const chordsByMeasure = new Map<number, ChordSymbol[]>()
  for (const chord of score.chords) {
    if (!chordsByMeasure.has(chord.measureIndex)) chordsByMeasure.set(chord.measureIndex, [])
    chordsByMeasure.get(chord.measureIndex)!.push(chord)
  }

  const inChordMode = editorState.mode === "chord"
  const cursor: ChordPosition | null =
    inChordMode && editorState.cursorPosition && editorState.chordTickOffset !== null
      ? { measureIndex: editorState.cursorPosition.measureIndex, tickOffset: editorState.chordTickOffset }
      : null
  const anchor = inChordMode ? editorState.chordSelectionAnchor : null
  const [rangeStart, rangeEnd] =
    cursor && anchor ? (compareChordPositions(anchor, cursor) <= 0 ? [anchor, cursor] : [cursor, anchor]) : [null, null]

  const boxTop = (baseline: number) => baseline - fontSize
  const boxHeight = fontSize + CHORD_BOX_PAD_BOTTOM

  const drawRow = (row: RowLayout) => {
    const pageElements = elements[row.pageIndex]
    const baseline = row.chordBandTop ?? row.chordCursorBaseline

    for (const measure of row.measures) {
      if (measure.isCollapsedBlock) continue

      // ── Range highlight (screen-only) ──
      if (rangeStart && rangeEnd && measure.measureIndex >= rangeStart.measureIndex && measure.measureIndex <= rangeEnd.measureIndex) {
        const chordScale = chordTicksPerLayoutTick(measure.division)
        for (const slot of measure.tickSlots) {
          const position = { measureIndex: measure.measureIndex, tickOffset: slot.tickOffset * chordScale }
          if (compareChordPositions(position, rangeStart) < 0 || compareChordPositions(position, rangeEnd) > 0) continue
          pageElements.push(
            <rect
              key={`chordsel-m${measure.measureIndex}-t${slot.tickOffset}`}
              className="screen-only"
              x={measure.x + slot.x}
              y={boxTop(baseline)}
              width={slot.width}
              height={boxHeight}
              fill={CHORD_SELECTION_FILL}
              pointerEvents="none"
            />,
          )
        }
      }

      // ── Stored chords ──
      for (const chord of chordsByMeasure.get(measure.measureIndex) ?? []) {
        const slot = chordSlotAt(measure, chord.tickOffset)
        if (!slot) continue   // at or past the content end: not drawn
        const isUnderCursor = cursor !== null && compareChordPositions(chord, cursor) === 0
        // A draft that differs from the stored chord replaces it on screen (drawn below).
        if (isUnderCursor && editorState.chordDraft !== chord.text) continue
        pageElements.push(
          chordTextElement(`chord-${chord.id}`, chord.text, chordTextX(slotCentreX(measure, slot), scoreFontSize), baseline, fontSize, {
            hit: chordHitValue(chord.measureIndex, chord.tickOffset),
          }),
        )
      }

      // ── Chord Mode cursor, draft and caret (screen-only) ──
      if (cursor && cursor.measureIndex === measure.measureIndex) {
        const slot = chordSlotAt(measure, cursor.tickOffset)
        if (!slot) continue
        const draft = editorState.chordDraft
        const textX = chordTextX(slotCentreX(measure, slot), scoreFontSize)
        const draftWidth = drawnTextWidth(draft, fontSize)
        const stored = (chordsByMeasure.get(measure.measureIndex) ?? []).find((chord) => chord.tickOffset === cursor.tickOffset)
        pageElements.push(
          <rect
            key="chord-cursor"
            data-scroll-anchor=""
            className="screen-only"
            x={textX - CHORD_CURSOR_PAD_X}
            y={boxTop(baseline)}
            width={Math.max(CHORD_CURSOR_MIN_WIDTH, draftWidth + CARET_GAP + CARET_WIDTH + 2 * CHORD_CURSOR_PAD_X)}
            height={boxHeight}
            rx={CHORD_CURSOR_RADIUS}
            ry={CHORD_CURSOR_RADIUS}
            fill={CHORD_CURSOR_FILL}
            stroke={CHORD_CURSOR_STROKE}
            strokeWidth={1}
            pointerEvents="none"
          />,
        )
        if (draft !== "" && draft !== stored?.text) {
          pageElements.push(chordTextElement("chord-draft", draft, textX, baseline, fontSize, { className: "screen-only" }))
        }
        pageElements.push(
          <rect
            key="chord-caret"
            className="screen-only"
            x={textX + draftWidth + CARET_GAP}
            y={baseline - fontSize * 0.8}
            width={CARET_WIDTH}
            height={fontSize}
            fill={CHORD_TEXT_FILL}
            pointerEvents="none"
          />,
        )
      }
    }
  }

  for (const row of flattenRows(plan)) drawRow(row)
  return elements
}
