import type { Score, Note, Part, Annotation, LyricLine, PartShownLookup, ChordSymbol, MidBarBreak } from "@/src/model"
import { computeNoteTicks, computeDivision, expectedMeasureLength, hasPickup, measureCount, voiceLineCount, voiceLinePitch, chordSlotTicks, chordTicksPerLayoutTick, buildTieTargets, activeMidBarBreaks } from "@/src/model/accessors"
import { parseCue, cueHasDotsBelow } from "./cue-syntax"
import { chordTextWidth } from "./chord-text"
import {
  DEFAULT_DIVISION,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
  BAR_NUMBER_BOX_HEIGHT_EXTRA,
  OVERLINE_COUNT,
  resolveLyricFontSize,
  SCORE_FONT,
  PAGE_PIXEL_SIZES,
  PX_PER_MM,
} from "@/src/model"

export type ViewMode = "page" | "pageless"

// ── Public interfaces ───────────────────────────────────────────────────────

export interface TickSlot {
  tickOffset: number
  x: number        // relative x within measure content (from left edge of content area)
  width: number
}

export interface NoteLayout {
  noteId: string
  tickOffset: number
  x: number        // absolute SVG x (center of numeral/dot)
  y: number        // absolute SVG y (numeral baseline)
  topY: number     // absolute SVG y (top of visual content: numeral cap + octave dots) — of voice line 1
  lineYs: number[] // numeral baseline per voice line, top to bottom (length 1 when unsplit); lineYs[0] === y
  bottomY: number  // baseline of the last voice line (=== y when unsplit)
  linePitch: number // this row/part's voice-line step in px — lets the cursor place an empty line
  slotX: number    // absolute SVG x (left edge of slot)
  slotWidth: number
  partId: string
  measureIndex: number
  voice: number
  overlineCount: number
}

// One half of a bar split by a mid-bar break: the head ends a row, the tail starts the next.
// Ticks are bar-relative in the bar's layout division; startTick is included, endTick is not.
export interface MeasurePiece {
  role: "head" | "tail"
  startTick: number
  endTick: number
  kind: MidBarBreak["kind"]
}

export interface MeasureLayout {
  measureIndex: number
  x: number        // absolute SVG x (left edge of measure)
  width: number    // total measure width (MEASURE_LEFT_PAD + sum of slot widths)
  tickSlots: TickSlot[]
  noteLayouts: Record<string, NoteLayout>  // noteId → NoteLayout
  division: number
  piece?: MeasurePiece   // absent = the whole bar
  // When set, stands in for `collapsedCount` consecutive rest-only measures; no TickSlots/noteLayouts.
  isCollapsedBlock?: boolean
  collapsedCount?: number
}

export interface RowLayout {
  rowIndex: number
  pageIndex: number      // index into LayoutPlan.pages of the page this row belongs to
  y: number              // absolute SVG y (top of row)
  height: number         // total height including all parts + lyric lines + spacing
  measures: MeasureLayout[]
  partOrder: string[]    // partIds shown in this row, in display order — a flagged (hideWhenEmpty) part that is empty here is absent; parts absent here have no entries in the partTops/partBaselines/... records below
  partTops: Record<string, number>      // partId → absolute SVG y (top of part's allocated space)
  partContentTops: Record<string, number> // partId → visual content top; excludes bar-number box + system annotation band for the first part
  partBaselines: Record<string, number> // partId → absolute SVG y of the numeral baseline
  partLyricTops: Record<string, Record<number, number>> // partId → { verseIndex → baseline }; a verse is absent from the inner map when it has no syllables anywhere in this row (hidden, no space reserved)
  partAnnotationTops: Record<string, number> // partId → baseline of the part's annotation band; absent if no annotations in the row
  systemAnnotationTop: number | null  // topmost system-band (partId:null) annotation baseline; null if none in the row
  voltaBandTop: number | null  // absolute SVG y where the volta bracket pass draws; null if no volta touches this row (v31)
  rehearsalBandTop: number | null  // top y of the rehearsal band (the stack's topmost band); null if no rehearsal mark in this row
  labelBandTop: number         // top y of the key/meter label band: bandStackTop, pushed down by the rehearsal band when there is one
  chordBandTop: number | null  // chord text baseline; null if the row has no shown chord (or showChords is off)
  chordCursorBaseline: number  // baseline for the Chord Mode cursor / draft: chordBandTop, or where the band would sit when none is reserved
  barlineTop: number     // absolute SVG y where barlines start (below bar-number-box padding, above first-part note content)
  bandStackTop: number   // absolute SVG y of the top of the first part's top-band stack (rehearsal → key/meter label → volta → system → chord → part annotation bands); every band anchors here
  barNumberBoxTop: number  // absolute SVG y of the top of the bar-number box; its bottom never goes below the top of the first part's note content
  contentX: number       // absolute SVG x where measures begin (after label + bar-number box)
  rowContentBottom: number  // absolute SVG y of the bottom of the last part's content (for barlines)
}

// A page owns its rows. Pageless is exactly one page covering the whole score — not a
// separate mode or a branch in any render pass.
export interface PageLayout {
  pageIndex: number
  y: number        // absolute SVG y (top of page, in the score's absolute coordinate space)
  width: number
  height: number
  rows: RowLayout[]
}

export interface LayoutPlan {
  pages: PageLayout[]
  canvasWidth: number
  canvasHeight: number
  partOrder: string[]   // all visible partIds in display order (row-independent; per-row sets live on RowLayout.partOrder)
  headerHeight: number  // height reserved for the full title block (page 0 only)
  runningHeadHeight: number  // height reserved for the running head (pages 1+)
  marginsPx: { top: number; right: number; bottom: number; left: number }  // Score.displaySettings.margins converted from mm to px
  invalidMeasures: Set<string>  // `${partId}:${measureIndex}` pairs whose voice-1 notes don't sum to the expected tick total
}

// rowIndex is global, so flattening back to one ordered list is always safe.
export function flattenRows(plan: LayoutPlan): RowLayout[] {
  return plan.pages.flatMap((p) => p.rows)
}

// ── Internal pipeline types ─────────────────────────────────────────────────

interface PrelimMeasure {
  measureIndex: number
  width: number
  tickSlots: TickSlot[]
  division: number
  noteTickMap: Map<string, { tickOffset: number; voice: number; partId: string }>
  hasShownChord: boolean   // at least one chord is drawn in this measure (showChords on, chord before the content end)
  shownChordTicks: number[]   // layout ticks of the drawn chords, so a split can tell which piece has one
  piece?: MeasurePiece
  isCollapsedBlock?: boolean
  collapsedCount?: number
}

// Fixed width for a collapsed multi-rest block — on the order of two base measure widths.
export const COLLAPSED_BLOCK_WIDTH = BASE_NOTE_WIDTH * 3 + MEASURE_LEFT_PAD + MEASURE_RIGHT_PAD

interface RowGroup {
  measures: PrelimMeasure[]
}

interface AnnotationBandMetrics {
  partDepths: Record<string, number>  // partId → max COMBINED (point+span) annotation stack depth in this row
  sysMaxDepth: number                 // max combined stack depth for system-band (partId:null) annotations
  sysAnnotationBandH: number          // total height of the system annotation band (0 if none)
  bandH: number                       // base single-slot band height (annFontSize + bottom gap)
  ascent: number                      // baseline offset from band top (= annFontSize)
  stackStepH: number                  // height reserved per additional stacked annotation
  partPointDepths: Record<string, number>  // partId → point-lane-only depth (span lane sits above it)
  sysPointMaxDepth: number                  // system-band point-lane-only depth
  partCueExtra: Record<string, number>      // partId → CUE_LOW_DOT_EXTENT if a cue in this row has low dots
}

interface PartHeightBudgets {
  maxAbove: Record<string, number>        // partId → max px above baseline needed in this row
  maxBelow: Record<string, number>        // partId → max px below baseline needed in this row
  firstPartNaturalAbove: number           // maxAbove for the first part before box-clearance adjustment
  aboveReserveH: number                   // height reserved above the first part's note content: max(box height, band stack height)
  bandStackH: number                      // combined height of the first part's top bands, including their gaps
}

interface RowPositions {
  partTops: Record<string, number>
  partContentTops: Record<string, number>
  partBaselines: Record<string, number>
  partLyricTops: Record<string, Record<number, number>>
  partAnnotationTops: Record<string, number>
  barlineTop: number
  bandStackTop: number
  barNumberBoxTop: number
  systemAnnotationTop: number | null
  voltaBandTop: number | null
  rehearsalBandTop: number | null
  labelBandTop: number
  chordBandTop: number | null
  chordCursorBaseline: number
  rowContentBottom: number
}

// Heights of the first part's top bands that are not annotation bands. 0 = band not reserved in this row.
// Stack order, top down: rehearsal, label, volta, system annotation, chord, first part's annotation band.
interface TopBandHeights {
  rehearsalBandH: number
  labelBandH: number
  voltaBandH: number
  chordBandH: number
}

// ── Span-annotation interval ordering & packing ─────────────────────────────
// Shared by layout (reserves band height, pre-pixel-geometry) and the annotation renderer (reuses
// the same ordering from NoteLayout), so the two passes always agree on overlap.

// Big enough that no measure's tick range collides with the next measure's.
export const ORDER_MEASURE_MULT = 1_000_000

export function noteOrderKey(measureIndex: number, tickOffset: number): number {
  return measureIndex * ORDER_MEASURE_MULT + tickOffset
}

export interface SpanInterval {
  id: string
  start: number   // -Infinity when the span starts before the row/range being packed
  end: number     // +Infinity when the span continues past the row/range being packed
}

// Sorts by start, assigns each span the lowest free level (touching endpoints count as
// overlapping), reusing a freed lower level rather than drifting upward.
export function packSpanLevels(spans: SpanInterval[]): Map<string, number> {
  const indexed = spans.map((s, i) => ({ ...s, i }))
  indexed.sort((a, b) => a.start - b.start || a.i - b.i)
  const levelEnds: number[] = []
  const result = new Map<string, number>()
  for (const s of indexed) {
    let level = 0
    while (level < levelEnds.length && s.start <= levelEnds[level]) level++
    levelEnds[level] = s.end
    result.set(s.id, level)
  }
  return result
}

// A point annotation (dynamic, text, …) as the lane packer sees it.
// `order` = score position. `level` = its line (index among marks on the same slot).
export interface LanePoint {
  order: number
  level: number
  // A dynamic may share a line with a hairpin end ("p < mf"); the hairpin is trimmed to clear it.
  // Any other mark on a hairpin's end slot pushes the hairpin up.
  isDynamic: boolean
}

// Packs hairpins into the SAME lines as point annotations, lowest line first ("p < mf" = one line).
// A span skips a line when:
//   • another span there overlaps it (touching counts, as in packSpanLevels)
//   • a point there sits strictly inside its range
//   • a non-dynamic point there sits on its first or last slot
// Returns each span's line + total depth. Used by Pass 1 (height) and the annotation renderer
// (placement), so the two always agree.
export function packAnnotationLanes(spans: SpanInterval[], points: LanePoint[]): { spanLevels: Map<string, number>; depth: number } {
  const indexed = spans.map((span, i) => ({ ...span, i }))
  indexed.sort((a, b) => a.start - b.start || a.i - b.i)
  const placed: { start: number; end: number; level: number }[] = []
  const spanLevels = new Map<string, number>()
  let depth = points.reduce((max, point) => Math.max(max, point.level + 1), 0)
  const blocked = (span: SpanInterval, level: number): boolean =>
    placed.some((other) => other.level === level && span.start <= other.end && other.start <= span.end) ||
    points.some((point) => point.level === level && (
      (span.start < point.order && point.order < span.end) ||
      (!point.isDynamic && (point.order === span.start || point.order === span.end))
    ))
  for (const span of indexed) {
    let level = 0
    while (blocked(span, level)) level++
    placed.push({ start: span.start, end: span.end, level })
    spanLevels.set(span.id, level)
    depth = Math.max(depth, level + 1)
  }
  return { spanLevels, depth }
}

// Score-order key of a point annotation (same scale as noteOrderKey).
// Measure-anchored = measure start. Right-aligned navigation = measure end.
export function pointAnnotationOrder(a: Annotation, noteOrder: number | undefined): number {
  if (isRightAlignedNavigation(a)) return noteOrderKey(a.measureIndex, ORDER_MEASURE_MULT - 1)
  if (a.type !== "navigation" && a.noteId !== null && noteOrder !== undefined) return noteOrder
  return noteOrderKey(a.measureIndex, 0)
}

// ── Numeral geometry helpers ─────────────────────────────────────────────────

// Approximate cap height of a numeral glyph above its baseline; shared by layout and note/articulation renderers.
export function numeralCapH(fontSize: number): number { return fontSize * 0.75 }

// ── Duration helpers ────────────────────────────────────────────────────────
// Tick arithmetic lives in src/model/accessors/ticks.ts; re-exported for the layout pipeline.

export { computeNoteTicks, computeDivision }

// ── Text measurement ────────────────────────────────────────────────────────

export type MeasureTextFn = (text: string, fontSize: number) => number

const CHAR_WIDTH_ESTIMATE_RATIO = 0.55  // fallback char-width estimate as fraction of fontSize

function defaultMeasureText(text: string, fontSize: number): number {
  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.font = `${fontSize}px ${SCORE_FONT}`  // same size + font the lyric renderer draws with
        return ctx.measureText(text).width
      }
    } catch {
      // fall through to estimate
    }
  }
  return text.length * fontSize * CHAR_WIDTH_ESTIMATE_RATIO
}

// ── Slot min-width ──────────────────────────────────────────────────────────

function slotMinWidth(note: Note, fontSize: number): number {
  if (note.type === "dot") return BASE_NOTE_WIDTH
  let w = BASE_NOTE_WIDTH
  if (note.accidental === "natural") w += fontSize * 0.5
  return w
}

// ── Header height estimate ───────────────────────────────────────────────────
// A height budget approximating header-renderer.tsx's actual draw — keep in sync if that renderer's rhythm changes.

const HEADER_TITLE_FONT_SCALE = 2.2      // title block height as a fontSize multiple
const HEADER_TITLE_GAP = 12              // px — initial top pad + gap after title
const HEADER_SUBTITLE_FONT_SCALE = 1.4
const HEADER_SUBTITLE_GAP = 6
export const HEADER_ATTRIBUTION_FONT_SCALE = 0.9  // composer/lyricist/arranger line (shared with header-renderer)
// px between credit lines, added to the font height. Same gap the arranger always had (shared with header-renderer).
export const HEADER_CREDIT_LINE_GAP = 6
const HEADER_KEYLINE_FONT_SCALE = 1.2      // key/time/tempo line
const HEADER_KEYLINE_GAP = 8
// Tempo line (line 2 of the key block) — header-renderer.tsx positions it from these same two values.
export const HEADER_TEMPO_LINE_FONT_SCALE = 0.9
export const HEADER_TEMPO_LINE_GAP = 4
const HEADER_BOTTOM_GAP = 10             // px — gap before the first row

// Height of the header's tempo line. The print layout takes it back when key and tempo share a line.
export function headerTempoLineHeight(fontSize: number): number {
  return fontSize * HEADER_TEMPO_LINE_FONT_SCALE + HEADER_TEMPO_LINE_GAP
}

export function creditLineStep(fontSize: number): number {
  return fontSize * HEADER_ATTRIBUTION_FONT_SCALE + HEADER_CREDIT_LINE_GAP
}

// A credit field is typed with a newline between lines. Trailing empty lines are dropped, inner ones kept.
function creditLines(credit: string | null): string[] {
  if (!credit) return []
  const lines = credit.split("\n")
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
  return lines
}

// Credit columns of the title block. Height estimate and renderer both read this, so they can't drift.
// `right` = composer lines, then arranger lines (from index arrangerStart).
// Composer and arranger are drawn as typed: no automatic prefix (arranger v3.8, composer v3.10).
// arrangerStart only names React keys.
export function creditColumns(score: Score): { left: string[]; right: string[]; arrangerStart: number } {
  const left = creditLines(score.lyricist)
  const composer = creditLines(score.composer)
  const arranger = creditLines(score.arranger)
  return { left, right: [...composer, ...arranger], arrangerStart: composer.length }
}

function estimateHeaderHeight(score: Score): number {
  const fontSize = score.displaySettings.fontSize
  let h = fontSize * HEADER_TITLE_FONT_SCALE + HEADER_TITLE_GAP
  if (score.subtitle) h += fontSize * HEADER_SUBTITLE_FONT_SCALE + HEADER_SUBTITLE_GAP
  const { left, right } = creditColumns(score)
  const creditLineCount = Math.max(left.length, right.length)
  if (creditLineCount > 0) h += score.displaySettings.titleCreditGap + fontSize * HEADER_ATTRIBUTION_FONT_SCALE + (creditLineCount - 1) * creditLineStep(fontSize)
  h += fontSize * HEADER_KEYLINE_FONT_SCALE + HEADER_KEYLINE_GAP
  h += headerTempoLineHeight(fontSize)
  h += HEADER_BOTTOM_GAP
  return Math.ceil(h)
}

// One-line running head on continuation pages — shorter than the page-0 title block.
const RUNNING_HEAD_FONT_SCALE = 1.0
const RUNNING_HEAD_GAP = 10  // px — initial top pad + gap before the first row

function estimateRunningHeadHeight(score: Score): number {
  const fontSize = score.displaySettings.fontSize
  return Math.ceil(fontSize * RUNNING_HEAD_FONT_SCALE + RUNNING_HEAD_GAP)
}

// ── Note vertical geometry ────────────────────────────────────────────────────

const NOTE_TOP_CLEARANCE = 4      // px gap between numeral cap and the note's visual top boundary
export const NOTE_BOTTOM_CLEARANCE = 4   // px gap below numeral baseline for descenders and layout comfort
// Arc geometry for slurs and ties. Lives here (not in the renderers) to avoid a circular import
// with the row height budget.
export const ARC_HEIGHT_MAX = 20         // px — max control-point offset of a slur/tie arc
export const SLUR_ANCHOR_GAP = 2         // px clearance between a note's content and an arc's endpoints (above or below)
const ARC_STROKE_ALLOWANCE = 1           // px — half a selected arc's stroke, rounded up
const BELOW_ARC_LYRIC_GAP = 2            // px kept between a below arc's lowest point and the lyric band
// A quadratic arc's apex is half its control-point offset: a below arc dips at most ARC_HEIGHT_MAX / 2.
export const BELOW_ARC_DIP_H = ARC_HEIGHT_MAX / 2 + ARC_STROKE_ALLOWANCE
// An above arc rises at most ARC_HEIGHT_MAX / 2 over its endpoints. The endpoint gap already sits
// inside NOTE_TOP_CLEARANCE, so only the rise (plus stroke) is added to the part's height above.
export const ABOVE_ARC_RISE_H = ARC_HEIGHT_MAX / 2 + ARC_STROKE_ALLOWANCE
const ABOVE_ARC_BAND_GAP = 2             // px kept between an above arc's apex and anything stacked over it (hairpins, annotations)

// px from a note line's baseline down to a below arc's endpoints (ties, "below" slurs).
// Just under the numeral, or under its below-octave dots. No descenders, so the arc hugs the glyph.
export function belowArcAnchorOffset(octave: number): number {
  return octaveDotsBelow(octave) + SLUR_ANCHOR_GAP
}
export const OCTAVE_DOT_STEP = 5         // px per additional octave level (stacked dot spacing)
export const OCTAVE_BELOW_EXTRA = 4      // px extra clearance for the sub-baseline octave dot zone
const MIN_SLOT_WIDTH = 4          // px — tick slots are never narrower than this
const TUPLET_HEIGHT_ABOVE_OVERLINES = 8   // px — tuplet bracket budget when overlines are present
const TUPLET_HEIGHT_NO_OVERLINES = 12     // px — tuplet bracket budget when no overlines
const ARTICULATION_ABOVE_GAP = 2   // px — layout gap above overlines before first articulation
const ARTICULATION_STEP_H = 8      // px — layout height reserved per articulation symbol
export const ANNOTATION_FONT_SCALE = 0.85   // annotation text size relative to score fontSize (shared with renderer)
export const ANNOTATION_STACK_STEP_EXTRA = 2  // px added to annotation font size per stacked slot (shared with annotation-renderer)
export const CUE_LOW_DOT_EXTENT = 4         // px a cue's low dots add to its band (shared with annotation-renderer)
export const ANNOTATION_BAND_BOTTOM_GAP = 6 // px gap below annotation text before the next content (shared with layout.test.ts)
// Chords (v3.8). Upright, regular weight, so they read apart from italic annotations.
export const CHORD_FONT_SCALE = 0.85        // chord text size relative to score fontSize (shared with chord-renderer)
export const CHORD_BAND_BOTTOM_GAP = 6      // px gap below chord text before the next band or the notes
export const CHORD_SLOT_GAP = 3             // px kept clear on each side of a chord inside its slot
const CHORD_NUMERAL_WIDTH_SCALE = 0.5       // numeral glyph width as a fraction of fontSize; puts a chord's left edge on its numeral's left edge
// Rehearsal marks (v3.8). Bold text in a box, in the row's topmost band.
export const REHEARSAL_FONT_SCALE = 0.95    // rehearsal text size relative to score fontSize (shared with annotation-renderer)
export const REHEARSAL_BOX_PAD_X = 4        // px between the text and the box's left / right edge
export const REHEARSAL_BOX_PAD_Y = 2        // px between the text and the box's top / bottom edge
const REHEARSAL_BAND_BOTTOM_GAP = 4         // px gap below the box before the next band

export function rehearsalBoxHeight(fontSize: number): number {
  return fontSize * REHEARSAL_FONT_SCALE + 2 * REHEARSAL_BOX_PAD_Y
}

// Left x of a chord drawn on a slot whose numeral is centred at slotCenterX.
export function chordTextX(slotCenterX: number, fontSize: number): number {
  return slotCenterX - (fontSize * CHORD_NUMERAL_WIDTH_SCALE) / 2
}

// The tick slot of a chord position (chord tick unit) in a laid-out measure. Undefined when the
// position is not a slot: chords hidden, chord past the content end, or a collapsed block.
export function chordSlotAt(measure: MeasureLayout, chordTickOffset: number): TickSlot | undefined {
  if (measure.isCollapsedBlock) return undefined
  const layoutTick = chordTickOffset / chordTicksPerLayoutTick(measure.division)
  return measure.tickSlots.find((slot) => slot.tickOffset === layoutTick)
}

export function barNumberBoxHeight(fontSize: number): number {
  return fontSize + BAR_NUMBER_BOX_HEIGHT_EXTRA   // px — the bar-number box's height; shares height with the top bands
}
const PART_ANNOTATION_TOP_GAP = 4           // px gap between bar-number box bottom and the first part's annotation band top
export const KEY_CHANGE_FONT_SCALE = 0.75   // key/meter-change label text size relative to score fontSize (shared with header-renderer)
const LABEL_BAND_BOTTOM_GAP = 4             // px gap below a key/meter-change label before note content
export const LYRIC_LINE_H = 14            // px — minimum height per lyric text line (verse spacing); floor at any lyric size
export const LYRIC_FIRST_BASELINE_GAP = 12 // px — minimum gap from a part's content bottom to verse-0 baseline; floor at any lyric size
const LYRIC_REFERENCE_FONT_SIZE = 16 * 0.82   // px — the lyric size (default score font × default scale) the two px constants above were tuned at
export const LYRIC_LINE_H_RATIO = LYRIC_LINE_H / LYRIC_REFERENCE_FONT_SIZE                        // line height as a multiple of the lyric size
export const LYRIC_FIRST_BASELINE_GAP_RATIO = LYRIC_FIRST_BASELINE_GAP / LYRIC_REFERENCE_FONT_SIZE // first-baseline gap as a multiple of the lyric size

// Verse line height at a given lyric size — never below today's fixed value, so spacing never shrinks.
export function lyricLineHeight(lyricFontSize: number): number {
  return Math.max(LYRIC_LINE_H, Math.round(lyricFontSize * LYRIC_LINE_H_RATIO))
}

// Gap from a part's content bottom to its first verse baseline at a given lyric size.
export function lyricFirstBaselineGap(lyricFontSize: number): number {
  return Math.max(LYRIC_FIRST_BASELINE_GAP, Math.round(lyricFontSize * LYRIC_FIRST_BASELINE_GAP_RATIO))
}
const LYRIC_BAND_BOTTOM_PAD = 4           // px — descender pad below the last verse of a part
const LYRIC_BOTTOM_PAD = 8                // px — inter-row padding at the bottom of each row

export const OVERLINE_BOTTOM_GAP = 3   // px gap between note-y to the bottom-most overline
export const OVERLINE_STROKE_WIDTH = 1
export const OVERLINE_INTER_GAP = 2

// Single source of truth for groupTopY, used by the overline renderer.
export function noteVisualTopY(noteBaseline: number, octave: number, fontSize: number): number {
  const topY = noteBaseline - numeralCapH(fontSize) - NOTE_TOP_CLEARANCE
  if (octave <= 0) return topY
  return topY - (octave - 1) * OCTAVE_DOT_STEP
}

// Used by computeLayout to size rows.
function noteAboveBaselineH(note: Note, fontSize: number, linePitch: number): number {
  const octave = note.octave ?? 0
  // Numeral cap + clearance gap + octave dot zone (mirrors noteVisualTopY)
  let h = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE + (octave > 0 ? (octave - 1) * OCTAVE_DOT_STEP : 0)
  // Overlines
  const olCount = OVERLINE_COUNT[note.duration]
  h += OVERLINE_BOTTOM_GAP + olCount * (OVERLINE_STROKE_WIDTH + OVERLINE_INTER_GAP)
  // Tuplet bracket + bracket numeral text above overlines (or above topY if no overlines)
  if (note.tuplet !== null) h += olCount > 0 ? TUPLET_HEIGHT_ABOVE_OVERLINES : TUPLET_HEIGHT_NO_OVERLINES
  // Articulation symbols above the overline/bracket anchor
  if (note.articulations.length > 0) h += ARTICULATION_ABOVE_GAP + note.articulations.length * ARTICULATION_STEP_H
  // A split note's top line sits half a stack above the part baseline.
  return h + ((voiceLineCount(note) - 1) / 2) * linePitch
}

// ── Divisi (split pitches) vertical geometry ─────────────────────────────────

export const DIVISI_LINE_PITCH_SCALE = 1.0   // voice-line step as a multiple of fontSize, before inner octave dots

// Px a line's octave dots reach above / below its numeral (same figures the budgets use).
function octaveDotsAbove(octave: number): number { return octave > 0 ? (octave - 1) * OCTAVE_DOT_STEP + NOTE_TOP_CLEARANCE : 0 }
function octaveDotsBelow(octave: number): number { return octave < 0 ? OCTAVE_BELOW_EXTRA + (-octave - 1) * OCTAVE_DOT_STEP : 0 }

// Voice-line step for one part in one row: the base step, widened by the largest pair of octave
// dots that sit between two adjacent lines of any split note (upper line's dots below + lower
// line's dots above). A row with no split gets the base step (used only for the empty-line cursor).
export function divisiLinePitch(notes: Note[], fontSize: number): number {
  let innerDotExtent = 0
  for (const note of notes) {
    const lineCount = voiceLineCount(note)
    for (let line = 1; line < lineCount; line++) {
      const upper = voiceLinePitch(note, line)
      const lower = voiceLinePitch(note, line + 1)
      if (!upper || !lower) continue
      innerDotExtent = Math.max(innerDotExtent, octaveDotsBelow(upper.octave) + octaveDotsAbove(lower.octave))
    }
  }
  return fontSize * DIVISI_LINE_PITCH_SCALE + innerDotExtent
}

// Baseline of voice line `lineIndex` (0-based) in a stack of `lineCount` centred on the part baseline.
export function divisiLineY(partBaseline: number, lineIndex: number, lineCount: number, linePitch: number): number {
  return partBaseline + (lineIndex - (lineCount - 1) / 2) * linePitch
}

// Total pixel height below the numeral baseline a note requires.
function noteBelowBaselineH(note: Note, fontSize: number, linePitch: number): number {
  const lineCount = voiceLineCount(note)
  const octave = (lineCount > 1 ? voiceLinePitch(note, lineCount)?.octave : note.octave) ?? 0
  const stackHalfH = ((lineCount - 1) / 2) * linePitch
  let h = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
  h += octaveDotsBelow(octave)
  return h + stackHalfH
}

// ── Phase 1: build per-measure tick slots ────────────────────────────────────

function buildPrelimMeasures(
  score: Score,
  visibleParts: Part[],
  numMeasures: number,
  measureText: MeasureTextFn,
): PrelimMeasure[] {
  const { measureProperties, displaySettings } = score
  const chordFontSize = displaySettings.fontSize * CHORD_FONT_SCALE

  // Chords per measure, only when they are shown. Hidden chords must not change the page at all.
  const chordsByMeasure = new Map<number, ChordSymbol[]>()
  if (displaySettings.showChords) {
    for (const chord of score.chords) {
      if (!chordsByMeasure.has(chord.measureIndex)) chordsByMeasure.set(chord.measureIndex, [])
      chordsByMeasure.get(chord.measureIndex)!.push(chord)
    }
  }

  const syllableWidthCache = new Map<string, number>()
  function getSyllableWidth(text: string): number {
    if (!syllableWidthCache.has(text)) {
      syllableWidthCache.set(text, measureText(text, resolveLyricFontSize(displaySettings)))
    }
    return syllableWidthCache.get(text)!
  }

  const result: PrelimMeasure[] = []

  for (let mi = 0; mi < numMeasures; mi++) {
    // collapseMeasures sets collapsed/collapseGroupSize once per measure index — independent of part visibility/order.
    const headMeasureProperty = measureProperties[mi]
    if (headMeasureProperty?.collapsed) {
      if (headMeasureProperty.collapseGroupSize !== null) {
        const count = headMeasureProperty.collapseGroupSize
        result.push({
          measureIndex: mi,
          width: COLLAPSED_BLOCK_WIDTH,
          tickSlots: [],
          division: DEFAULT_DIVISION,
          noteTickMap: new Map(),
          hasShownChord: false,
          shownChordTicks: [],
          isCollapsedBlock: true,
          collapsedCount: count,
        })
        mi += count - 1  // skip the remaining measures in the group (for-loop adds one more)
      }
      // Non-head measures inside an already-emitted group are skipped without their own entry.
      continue
    }

    // All notes from all visible parts at this measure index
    const allNotes: Note[] = []
    for (const part of visibleParts) {
      const m = part.measures[mi]
      if (m) allNotes.push(...m.notes)
    }
    const division = computeDivision(allNotes)

    // Compute tick offsets per part per voice
    const noteTickMap = new Map<string, { tickOffset: number; voice: number; partId: string }>()
    for (const part of visibleParts) {
      const m = part.measures[mi]
      if (!m) continue
      const byVoice = new Map<number, Note[]>()
      for (const note of m.notes) {
        if (!byVoice.has(note.voice)) byVoice.set(note.voice, [])
        byVoice.get(note.voice)!.push(note)
      }
      for (const [, voiceNotes] of byVoice) {
        let tick = 0
        for (const note of voiceNotes) {
          noteTickMap.set(note.id, { tickOffset: tick, voice: note.voice, partId: part.id })
          tick += computeNoteTicks(note, division)
        }
      }
    }

    // Collect distinct tick offsets from voice-1 notes across all parts
    const tickSet = new Set<number>()
    for (const [, info] of noteTickMap) {
      if (info.voice === 1) tickSet.add(info.tickOffset)
    }

    // Chords: merge the measure's chord slots into its ticks, so a chord whose notes were
    // rewritten (no note starts there any more) still gets a slot of its own. Each shown
    // chord also asks its slot for room: text width + CHORD_SLOT_GAP on both sides.
    // Chord ticks are in the fixed chord unit; `/ chordScale` converts to this measure's ticks.
    const chordWidthAtTick = new Map<number, number>()
    const measureChords = chordsByMeasure.get(mi)
    if (measureChords) {
      const chordScale = chordTicksPerLayoutTick(division)
      const chordByChordTick = new Map(measureChords.map((chord) => [chord.tickOffset, chord]))
      for (const chordTick of chordSlotTicks(score, mi)) {
        const layoutTick = chordTick / chordScale
        tickSet.add(layoutTick)
        const chord = chordByChordTick.get(chordTick)
        if (chord) chordWidthAtTick.set(layoutTick, chordTextWidth(chord.text, chordFontSize, measureText))
      }
    }
    const sortedTicks = Array.from(tickSet).sort((a, b) => a - b)

    // Build map: tickOffset → notes at that tick (voice 1, all parts)
    const notesAtTick = new Map<number, Array<{ note: Note; partId: string }>>()
    for (const part of visibleParts) {
      const m = part.measures[mi]
      if (!m) continue
      for (const note of m.notes) {
        if (note.voice !== 1) continue
        const info = noteTickMap.get(note.id)
        if (!info) continue
        const t = info.tickOffset
        if (!notesAtTick.has(t)) notesAtTick.set(t, [])
        notesAtTick.get(t)!.push({ note, partId: part.id })
      }
    }

    // Lyric widths at each tick offset (all lyric lines, all visible parts)
    const lyricWidthAtTick = new Map<number, number>()
    for (const part of visibleParts) {
      const m = part.measures[mi]
      if (!m) continue
      for (const lyricLine of part.lyricLines) {
        for (const note of m.notes) {
          const syl = lyricLine.syllables[note.id]
          if (!syl?.text) continue
          const info = noteTickMap.get(note.id)
          if (!info) continue
          const w = getSyllableWidth(syl.text) + 2 * displaySettings.lyricSyllableMargin
          const existing = lyricWidthAtTick.get(info.tickOffset) ?? 0
          lyricWidthAtTick.set(info.tickOffset, Math.max(existing, w))
        }
      }
    }

    // Slot widths: the widest of the notes, the lyric syllables and the chord at each tick.
    const slotWidths = sortedTicks.map((tick) => {
      const notesHere = notesAtTick.get(tick) ?? []
      let minW = 0
      for (const { note } of notesHere) {
        minW = Math.max(minW, slotMinWidth(note, displaySettings.fontSize))
      }
      const lyricW = lyricWidthAtTick.get(tick) ?? 0
      const chordW = chordWidthAtTick.has(tick) ? chordWidthAtTick.get(tick)! + 2 * CHORD_SLOT_GAP : 0
      return Math.max(minW, lyricW, chordW, MIN_SLOT_WIDTH)
    })
    separateNeighbouringChords(sortedTicks, slotWidths, chordWidthAtTick)

    // Build tick slots
    const tickSlots: TickSlot[] = []
    let relX = MEASURE_LEFT_PAD
    sortedTicks.forEach((tick, slotIndex) => {
      tickSlots.push({ tickOffset: tick, x: relX, width: slotWidths[slotIndex] })
      relX += slotWidths[slotIndex]
    })

    result.push({
      measureIndex: mi,
      width: relX + MEASURE_RIGHT_PAD,
      tickSlots,
      division,
      noteTickMap,
      hasShownChord: chordWidthAtTick.size > 0,
      shownChordTicks: [...chordWidthAtTick.keys()],
    })
  }

  return result
}

// A chord starts at its numeral's left edge (near the slot centre), so it can reach past its own
// slot. This keeps two chords of one measure apart: when a chord would touch the next chord,
// its slot grows until CHORD_SLOT_GAP is left between them. Mutates slotWidths.
function separateNeighbouringChords(sortedTicks: number[], slotWidths: number[], chordWidthAtTick: Map<number, number>): void {
  const chordSlotIndexes = sortedTicks.flatMap((tick, slotIndex) => (chordWidthAtTick.has(tick) ? [slotIndex] : []))
  for (let i = 0; i + 1 < chordSlotIndexes.length; i++) {
    const current = chordSlotIndexes[i]
    const next = chordSlotIndexes[i + 1]
    // Distance from this chord's left edge to the next chord's left edge = centre to centre.
    let centreDistance = slotWidths[current] / 2 + slotWidths[next] / 2
    for (let between = current + 1; between < next; between++) centreDistance += slotWidths[between]
    const shortfall = chordWidthAtTick.get(sortedTicks[current])! + CHORD_SLOT_GAP - centreDistance
    // Only half of a slot's extra width lands between the two centres, so add twice the shortfall.
    if (shortfall > 0) slotWidths[current] += 2 * shortfall
  }
}

// ── Phase 1b: measure duration validation ───────────────────────────────────

// Flags (part, measure) pairs whose voice-1 total differs from expectedMeasureLength.
function computeInvalidMeasures(
  score: Score,
  visibleParts: Part[],
  prelimMeasures: PrelimMeasure[],
): Set<string> {
  const invalid = new Set<string>()

  for (const pm of prelimMeasures) {
    if (pm.isCollapsedBlock) continue  // all-rest by precondition — never worth flagging
    const expectedLength = expectedMeasureLength(score, pm.measureIndex)
    const expectedTicks = expectedLength.numerator * (4 * pm.division / expectedLength.denominator)

    for (const part of visibleParts) {
      const m = part.measures[pm.measureIndex]
      if (!m) continue
      const actualTicks = m.notes
        .filter((n) => n.voice === 1)
        .reduce((sum, n) => sum + computeNoteTicks(n, pm.division), 0)
      if (Math.round(actualTicks) !== Math.round(expectedTicks)) {
        invalid.add(`${part.id}:${pm.measureIndex}`)
      }
    }
  }

  return invalid
}

// ── Phase 1c: split bars at mid-bar breaks ──────────────────────────────────

// Each broken bar becomes a head and a tail. Tick offsets stay bar-relative, so beats, beams
// and chords need no change. Only the tail's slot x restarts at the left pad.
function splitAtMidBarBreaks(prelimMeasures: PrelimMeasure[], score: Score): PrelimMeasure[] {
  const breakByMeasure = new Map(activeMidBarBreaks(score).map((midBarBreak) => [midBarBreak.measureIndex, midBarBreak]))
  if (breakByMeasure.size === 0) return prelimMeasures

  return prelimMeasures.flatMap((pm) => {
    const midBarBreak = breakByMeasure.get(pm.measureIndex)
    if (!midBarBreak || pm.isCollapsedBlock) return [pm]
    const splitTick = midBarBreak.eighthOffset * (pm.division / 2)

    const buildPiece = (role: MeasurePiece["role"], startTick: number, endTick: number): PrelimMeasure => {
      const inPiece = (tick: number) => tick >= startTick && tick < endTick
      const ownSlots = pm.tickSlots.filter((slot) => inPiece(slot.tickOffset))
      const shift = ownSlots.length > 0 ? ownSlots[0].x - MEASURE_LEFT_PAD : 0
      const tickSlots = ownSlots.map((slot) => ({ ...slot, x: slot.x - shift }))
      const shownChordTicks = pm.shownChordTicks.filter(inPiece)
      return {
        ...pm,
        width: MEASURE_LEFT_PAD + tickSlots.reduce((sum, slot) => sum + slot.width, 0) + MEASURE_RIGHT_PAD,
        tickSlots,
        noteTickMap: new Map([...pm.noteTickMap].filter(([, info]) => inPiece(info.tickOffset))),
        shownChordTicks,
        hasShownChord: shownChordTicks.length > 0,
        piece: { role, startTick, endTick, kind: midBarBreak.kind },
      }
    }
    return [buildPiece("head", 0, splitTick), buildPiece("tail", splitTick, Number.POSITIVE_INFINITY)]
  })
}

// ── Phase 2: pack measures into rows ────────────────────────────────────────

// A collapsed block is atomic, so a lineBreaks entry inside it maps to the group's first measure.
function pmHasForcedBreak(pm: PrelimMeasure, lineBreakSet: Set<number>): boolean {
  if (pm.isCollapsedBlock) {
    const count = pm.collapsedCount ?? 1
    for (let i = 0; i < count; i++) {
      if (lineBreakSet.has(pm.measureIndex + i)) return true
    }
    return false
  }
  return lineBreakSet.has(pm.measureIndex)
}

function packMeasuresIntoRows(
  prelimMeasures: PrelimMeasure[],
  lineBreaks: number[],
  pageBreaks: number[],
  measuresPerRow: number,
  maxRowWidth: number,
  pickupBar: boolean,
): RowGroup[] {
  const rowGroups: RowGroup[] = []
  let currentGroup: PrelimMeasure[] = []
  let currentGroupWidth = 0
  // A page break forces a row break too — union both sets.
  const lineBreakSet = new Set([...lineBreaks, ...pageBreaks])

  for (let mi = 0; mi < prelimMeasures.length; mi++) {
    const pm = prelimMeasures[mi]

    // Forced line break. A tail always starts a row.
    const startsRow = pm.piece?.role === "tail" || pmHasForcedBreak(pm, lineBreakSet)
    if (startsRow && currentGroup.length > 0) {
      rowGroups.push({ measures: currentGroup })
      currentGroup = []
      currentGroupWidth = 0
    }

    // (a) Hard cap before appending. A leading tail or the pickup bar doesn't count toward it.
    const hasFreeSlot = currentGroup[0]?.piece?.role === "tail" || (pickupBar && currentGroup[0]?.measureIndex === 0)
    const rowCap = measuresPerRow + (hasFreeSlot ? 1 : 0)
    if (currentGroup.length === rowCap) {
      rowGroups.push({ measures: currentGroup })
      currentGroup = []
      currentGroupWidth = 0
    }

    // Append
    currentGroup.push(pm)
    currentGroupWidth += pm.width

    // (b) Width overflow: after appending
    if (currentGroupWidth > maxRowWidth && currentGroup.length > 1) {
      const popped = currentGroup.pop()!
      rowGroups.push({ measures: currentGroup })
      currentGroup = [popped]
      currentGroupWidth = popped.width
    }
    // If single measure overflows, emit it anyway (handled naturally — no re-check)
  }
  if (currentGroup.length > 0) rowGroups.push({ measures: currentGroup })

  return rowGroups
}

// ── Phase 3a: annotation band metrics ───────────────────────────────────────

// Navigation marks whose value renders at the measure's left edge. Every other navigation mark
// right-aligns at the measure's right edge, over the barline.
const LEFT_ALIGNED_NAVIGATION_VALUES = new Set(["segno", "coda"])

export function isRightAlignedNavigation(a: Annotation): boolean {
  return a.type === "navigation" && !LEFT_ALIGNED_NAVIGATION_VALUES.has(a.value)
}

// Folds into the point-annotation stacking key so a right-aligned mark (navigation) and a
// left-aligned one at the same measure don't stack together; two right-aligned marks still do.
export function annotationAlignment(a: Annotation): "left" | "right" {
  return isRightAlignedNavigation(a) ? "right" : "left"
}

// Total lines per part/system band in this row: point marks stacked per slot, hairpins packed
// into the same lines where they fit (packAnnotationLanes).
function computeLaneDepths(
  annotations: Annotation[],
  isInRow: (annotation: Annotation) => boolean,
  noteOrderMap: Map<string, number>,
  rowRange: RowRange,
): { partLaneDepths: Record<string, number>; sysLaneDepth: number } {
  const { start: rowStart, end: rowEnd } = rowRange

  // Points: level = index among marks on the same slot, in annotation order (as the renderer).
  const pointsByGroup = new Map<string, LanePoint[]>()
  const slotCount = new Map<string, number>()
  for (const a of annotations) {
    if (a.endNoteId !== null || a.type === "rehearsal") continue
    if (!isInRow(a)) continue
    const groupKey = a.partId ?? "__sys__"
    const slotKey = `${groupKey}:${a.measureIndex}:${a.noteId ?? ""}:${annotationAlignment(a)}`
    const level = slotCount.get(slotKey) ?? 0
    slotCount.set(slotKey, level + 1)
    const order = pointAnnotationOrder(a, a.noteId ? noteOrderMap.get(a.noteId) : undefined)
    if (!pointsByGroup.has(groupKey)) pointsByGroup.set(groupKey, [])
    pointsByGroup.get(groupKey)!.push({ order, level, isDynamic: a.type === "dynamic" })
  }

  const byGroup = new Map<string, SpanInterval[]>()
  for (const a of annotations) {
    if (a.endNoteId === null || a.noteId === null) continue
    const startOrder = noteOrderMap.get(a.noteId)
    const endOrder = noteOrderMap.get(a.endNoteId)
    if (startOrder === undefined || endOrder === undefined) continue
    if (endOrder < rowStart || startOrder > rowEnd) continue  // doesn't pass through this row
    const localStart = startOrder < rowStart ? Number.NEGATIVE_INFINITY : startOrder
    const localEnd = endOrder > rowEnd ? Number.POSITIVE_INFINITY : endOrder
    const key = a.partId ?? "__sys__"
    if (!byGroup.has(key)) byGroup.set(key, [])
    byGroup.get(key)!.push({ id: a.id, start: localStart, end: localEnd })
  }

  const partLaneDepths: Record<string, number> = {}
  let sysLaneDepth = 0
  const groupKeys = new Set([...pointsByGroup.keys(), ...byGroup.keys()])
  for (const key of groupKeys) {
    const { depth } = packAnnotationLanes(byGroup.get(key) ?? [], pointsByGroup.get(key) ?? [])
    if (key === "__sys__") sysLaneDepth = depth
    else partLaneDepths[key] = depth
  }
  return { partLaneDepths, sysLaneDepth }
}

function computeAnnotationBandMetrics(
  annotations: Annotation[],
  groupMeasureIdxs: Set<number>,
  fontSize: number,
  noteOrderMap: Map<string, number>,
  rowRange: RowRange,
): AnnotationBandMetrics {
  // A point mark belongs to the row that holds its score position: for a split bar, one piece.
  const isInRow = (a: Annotation): boolean => {
    if (!groupMeasureIdxs.has(a.measureIndex)) return false
    const order = pointAnnotationOrder(a, a.noteId ? noteOrderMap.get(a.noteId) : undefined)
    return order >= rowRange.start && order <= rowRange.end
  }
  const annFontSize = fontSize * ANNOTATION_FONT_SCALE
  const bandH = annFontSize + ANNOTATION_BAND_BOTTOM_GAP
  const ascent = annFontSize
  const stackStepH = annFontSize + ANNOTATION_STACK_STEP_EXTRA

  // Per-part max stack depth for point (non-span) annotations — slot-equality stacking, untouched.
  const partPointDepths: Record<string, number> = {}
  {
    const groupCount = new Map<string, number>()
    for (const a of annotations) {
      if (a.endNoteId !== null) continue
      if (!isInRow(a) || a.partId === null) continue
      const key = `${a.partId}:${a.measureIndex}:${a.noteId ?? ""}:${annotationAlignment(a)}`
      groupCount.set(key, (groupCount.get(key) ?? 0) + 1)
    }
    for (const [key, count] of groupCount) {
      const pid = key.slice(0, key.indexOf(":"))
      partPointDepths[pid] = Math.max(partPointDepths[pid] ?? 0, count)
    }
  }

  // System-band (partId:null) max stack depth, point annotations only.
  let sysPointMaxDepth = 0
  {
    const groupCount = new Map<string, number>()
    for (const a of annotations) {
      if (a.endNoteId !== null) continue
      if (a.type === "rehearsal") continue   // own band at the top of the stack, never packed into the system band
      if (!isInRow(a) || a.partId !== null) continue
      const key = `${a.measureIndex}:${a.noteId ?? ""}:${annotationAlignment(a)}`
      groupCount.set(key, (groupCount.get(key) ?? 0) + 1)
    }
    for (const [, count] of groupCount) {
      sysPointMaxDepth = Math.max(sysPointMaxDepth, count)
    }
  }

  const { partLaneDepths, sysLaneDepth } = computeLaneDepths(annotations, isInRow, noteOrderMap, rowRange)

  // Low dots hang below the baseline: grow the band. Same parseCue as the renderer.
  const partCueExtra: Record<string, number> = {}
  let sysCueExtra = 0
  for (const a of annotations) {
    if (a.type !== "modulationCue" || !isInRow(a)) continue
    if (!cueHasDotsBelow(parseCue(a.value))) continue
    if (a.partId === null) sysCueExtra = CUE_LOW_DOT_EXTENT
    else partCueExtra[a.partId] = CUE_LOW_DOT_EXTENT
  }

  // Combined depth per part/system: hairpins share lines with point marks where they fit.
  const partDepths: Record<string, number> = { ...partPointDepths }
  for (const [pid, depth] of Object.entries(partLaneDepths)) {
    partDepths[pid] = Math.max(partDepths[pid] ?? 0, depth)
  }
  const sysMaxDepth = Math.max(sysPointMaxDepth, sysLaneDepth)

  const sysAnnotationBandH = sysMaxDepth === 0
    ? 0
    : bandH + (sysMaxDepth - 1) * stackStepH + sysCueExtra

  return {
    partDepths,
    sysMaxDepth,
    sysAnnotationBandH,
    bandH,
    ascent,
    stackStepH,
    partPointDepths,
    sysPointMaxDepth,
    partCueExtra,
  }
}

// ── Phase 3a2: key/meter-change label band height ───────────────────────────
// Rows with a key/meter-change label reserve height for it (0 otherwise); one shared band
// serves both label kinds since they render side-by-side on one baseline.

function groupHasChangeLabel(score: Score, group: RowGroup): boolean {
  // A collapsed block's measureIndex = its first measure. That measure's key/meter change labels the block.
  for (const pm of group.measures) {
    if (pm.piece?.role === "tail") continue   // the label draws over the head
    const mp = score.measureProperties[pm.measureIndex]
    if (mp?.keyChange || mp?.timeSignatureChange) return true
  }
  return false
}

function computeLabelBandH(score: Score, group: RowGroup, fontSize: number): number {
  return groupHasChangeLabel(score, group) ? fontSize * KEY_CHANGE_FONT_SCALE + LABEL_BAND_BOTTOM_GAP : 0
}

// ── Phase 3a3: volta band height (v31) ──────────────────────────────────────
// Reserved above the annotation band, level with the bar-number box, only on rows a volta
// touches — always exactly one bracket deep, since voltas never overlap (spec: repeat-structure
// "Repeat and volta marks occupy dedicated vertical space").

// The band holds the whole bracket, text included, so a volta never crowds the row above.
// Top down: margin, text, gap, bracket line, minimum hook, margin.
export const VOLTA_TEXT_FONT_SCALE = 0.75
export const VOLTA_TEXT_GAP = 3            // px between the text baseline and the bracket line below it
export const VOLTA_HOOK_HEIGHT = 6         // px — the shortest a hook gets; it stretches down to the barline top
const VOLTA_TOP_MARGIN = 3                 // px above the volta text
const VOLTA_BOTTOM_MARGIN = 4              // px below the minimum hook

// px from the band top to the bracket line.
export function voltaLineOffset(fontSize: number): number {
  return VOLTA_TOP_MARGIN + numeralCapH(fontSize * VOLTA_TEXT_FONT_SCALE) + VOLTA_TEXT_GAP
}

export function voltaBandHeight(fontSize: number): number {
  return voltaLineOffset(fontSize) + VOLTA_HOOK_HEIGHT + VOLTA_BOTTOM_MARGIN
}

function groupTouchesVolta(score: Score, group: RowGroup): boolean {
  for (const pm of group.measures) {
    const count = pm.isCollapsedBlock ? (pm.collapsedCount ?? 1) : 1
    for (let i = 0; i < count; i++) {
      const mi = pm.measureIndex + i
      if (score.voltas.some((v) => v.startIndex <= mi && mi <= v.endIndex)) return true
    }
  }
  return false
}

function computeVoltaBandH(score: Score, group: RowGroup, fontSize: number): number {
  return groupTouchesVolta(score, group) ? voltaBandHeight(fontSize) : 0
}

// ── Phase 3a4: chord band and rehearsal band heights (v3.8) ──────────────────
// Both are reserved only in rows that have something to draw in them.

function computeChordBandH(group: RowGroup, fontSize: number): number {
  return group.measures.some((pm) => pm.hasShownChord) ? fontSize * CHORD_FONT_SCALE + CHORD_BAND_BOTTOM_GAP : 0
}

function computeRehearsalBandH(score: Score, groupMeasureIdxs: Set<number>, fontSize: number): number {
  const hasMark = score.annotations.some((a) => a.type === "rehearsal" && groupMeasureIdxs.has(a.measureIndex))
  return hasMark ? rehearsalBoxHeight(fontSize) + REHEARSAL_BAND_BOTTOM_GAP : 0
}

// Effective annotation band height for a single part (0 when no annotations in row).
function resolvePartAnnotationBandH(
  partDepths: Record<string, number>,
  partId: string,
  bandH: number,
  stackStepH: number,
  partCueExtra: Record<string, number>,
): number {
  const depth = partDepths[partId] ?? 0
  return depth === 0 ? 0 : bandH + (depth - 1) * stackStepH + (partCueExtra[partId] ?? 0)
}

// ── Per-row part sets (hideWhenEmpty) ───────────────────────────────────────

// A row's span in score order (noteOrderKey scale), both ends included.
interface RowRange {
  start: number
  end: number
}

function rowRangeOf(group: RowGroup): RowRange {
  const first = group.measures[0]
  const last = group.measures[group.measures.length - 1]
  const lastMeasureIndex = last.measureIndex + (last.isCollapsedBlock ? (last.collapsedCount ?? 1) - 1 : 0)
  return {
    start: noteOrderKey(first.measureIndex, first.piece?.startTick ?? 0),
    end: last.piece?.role === "head"
      ? noteOrderKey(last.measureIndex, last.piece.endTick) - 1
      : noteOrderKey(lastMeasureIndex, ORDER_MEASURE_MULT - 1),
  }
}

// Empty in a row = only rests (or rest dots) in all voices, and no annotation/span/slur anchored in or crossing the row.
function isPartEmptyInRange(
  score: Score,
  part: Part,
  rowRange: RowRange,
  noteOrderMap: Map<string, number>,
): boolean {
  const { start: rowStart, end: rowEnd } = rowRange
  const minMeasure = Math.floor(rowStart / ORDER_MEASURE_MULT)
  const maxMeasure = Math.floor(rowEnd / ORDER_MEASURE_MULT)
  for (let measureIndex = minMeasure; measureIndex <= maxMeasure; measureIndex++) {
    const measure = part.measures[measureIndex]
    if (!measure) continue
    const lastNonDotType = new Map<number, Note["type"]>()
    for (const note of measure.notes) {
      // The other piece of a split bar doesn't count, but its notes still set what a dot extends.
      const order = noteOrderMap.get(note.id)
      if (order !== undefined && (order < rowStart || order > rowEnd)) {
        if (note.type !== "dot") lastNonDotType.set(note.voice, note.type)
        continue
      }
      if (note.type === "note") return false
      if (note.type === "dot") {
        // A dot with no earlier note in its voice in this measure is treated as content (conservative).
        if (lastNonDotType.get(note.voice) !== "rest") return false
      } else {
        lastNonDotType.set(note.voice, note.type)
      }
    }
  }

  const overlapsRow = (startNoteId: string | null, endNoteId: string | null): boolean => {
    if (startNoteId === null || endNoteId === null) return false
    const startOrder = noteOrderMap.get(startNoteId)
    const endOrder = noteOrderMap.get(endNoteId)
    if (startOrder === undefined || endOrder === undefined) return false
    return !(endOrder < rowStart || startOrder > rowEnd)
  }

  for (const annotation of score.annotations) {
    if (annotation.partId !== part.id) continue
    if (annotation.endNoteId === null) {
      const order = pointAnnotationOrder(annotation, annotation.noteId ? noteOrderMap.get(annotation.noteId) : undefined)
      if (order >= rowStart && order <= rowEnd) return false
    } else if (overlapsRow(annotation.noteId, annotation.endNoteId)) {
      return false
    }
  }
  for (const slur of score.slurs) {
    if (slur.partId === part.id && overlapsRow(slur.startNoteId, slur.endNoteId)) return false
  }
  return true
}

// The parts drawn in one row: flagged-and-empty parts dropped, row 0 optionally exempt,
// and never empty — a row where everything would hide keeps the first visible part.
function computeRowPartSet(
  score: Score,
  visibleParts: Part[],
  rowIndex: number,
  rowRange: RowRange,
  noteOrderMap: Map<string, number>,
): Part[] {
  if (rowIndex === 0 && score.displaySettings.showAllPartsOnFirstSystem) return visibleParts
  const shown = visibleParts.filter(
    (part) => !part.hideWhenEmpty || !isPartEmptyInRange(score, part, rowRange, noteOrderMap)
  )
  return shown.length > 0 ? shown : visibleParts.slice(0, 1)
}

// Row membership as a (partId, measureIndex) lookup for navigation. Covers every measure
// inside a collapsed block. A measure outside every row (past the end) reads as shown.
export function buildPartShownLookup(plan: LayoutPlan): PartShownLookup {
  const shownByMeasure = new Map<number, Set<string>>()
  for (const row of flattenRows(plan)) {
    const shown = new Set(row.partOrder)
    for (const measure of row.measures) {
      const span = measure.isCollapsedBlock ? (measure.collapsedCount ?? 1) : 1
      // A split bar sits in two rows: a part is shown when either row shows it.
      for (let offset = 0; offset < span; offset++) {
        const index = measure.measureIndex + offset
        shownByMeasure.set(index, new Set([...(shownByMeasure.get(index) ?? []), ...shown]))
      }
    }
  }
  return (partId, measureIndex) => {
    const shown = shownByMeasure.get(measureIndex)
    return shown ? shown.has(partId) : true
  }
}

// ── Phase 3b: per-part height budgets ───────────────────────────────────────

interface BelowArcSpan { partId: string; startNoteId: string; endNoteId: string }

// Every "above" slur. Same shape as the below spans, so partsWithBelowArcs can filter it per row.
function collectAboveSlurSpans(score: Score): BelowArcSpan[] {
  return score.slurs
    .filter((slur) => slur.direction !== "below")
    .map((slur) => ({ partId: slur.partId, startNoteId: slur.startNoteId, endNoteId: slur.endNoteId }))
}

// Every below-note arc: each tie (dots skipped) + each "below" slur. Built once per layout; rows filter it.
function collectBelowArcSpans(score: Score): BelowArcSpan[] {
  const spans: BelowArcSpan[] = []
  for (const slur of score.slurs) {
    if (slur.direction === "below") spans.push({ partId: slur.partId, startNoteId: slur.startNoteId, endNoteId: slur.endNoteId })
  }
  const tieTargets = buildTieTargets(score)
  if (tieTargets.size === 0) return spans
  for (const part of score.parts) {
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        const targetId = tieTargets.get(note.id)
        if (targetId !== undefined) spans.push({ partId: part.id, startNoteId: note.id, endNoteId: targetId })
      }
    }
  }
  return spans
}

// Parts with a below-note arc in or through this row. Their budget covers the deepest possible
// arc, so it never touches the lyrics.
function partsWithBelowArcs(
  spans: BelowArcSpan[],
  noteOrderMap: Map<string, number>,
  rowRange: RowRange,
): Set<string> {
  const { start: rowStart, end: rowEnd } = rowRange
  const result = new Set<string>()
  for (const span of spans) {
    const startOrder = noteOrderMap.get(span.startNoteId)
    const endOrder = noteOrderMap.get(span.endNoteId)
    if (startOrder === undefined || endOrder === undefined) continue
    if (!(endOrder < rowStart || startOrder > rowEnd)) result.add(span.partId)
  }
  return result
}

// Height below the baseline that the deepest possible below arc needs, over these notes.
function belowArcH(notes: Note[], linePitch: number): number {
  let maxH = belowArcAnchorOffset(0)
  for (const note of notes) {
    const lineCount = voiceLineCount(note)
    const octave = (lineCount > 1 ? voiceLinePitch(note, lineCount)?.octave : note.octave) ?? 0
    const stackHalfH = ((lineCount - 1) / 2) * linePitch
    maxH = Math.max(maxH, stackHalfH + belowArcAnchorOffset(octave))
  }
  return maxH + BELOW_ARC_DIP_H + BELOW_ARC_LYRIC_GAP
}

// The notes of `part` drawn in one non-collapsed measure entry: for a split bar, one piece's notes.
function pieceNotes(pm: PrelimMeasure, part: Part): Note[] {
  if (pm.isCollapsedBlock) return []
  const notes = part.measures[pm.measureIndex]?.notes ?? []
  return pm.piece ? notes.filter((note) => pm.noteTickMap.has(note.id)) : notes
}

function rowPartNotes(group: RowGroup, part: Part): Note[] {
  return group.measures.flatMap((pm) => pieceNotes(pm, part))
}

function computePartHeightBudgets(
  group: RowGroup,
  visibleParts: Part[],
  partOrder: string[],
  annMetrics: AnnotationBandMetrics,
  bands: TopBandHeights,
  displaySettings: Score["displaySettings"],
  belowArcParts: Set<string>,
  aboveArcParts: Set<string>,
): PartHeightBudgets {
  const { rehearsalBandH, labelBandH, voltaBandH, chordBandH } = bands
  const { partDepths, sysAnnotationBandH, bandH, stackStepH, partCueExtra } = annMetrics
  const fontSize = displaySettings.fontSize

  const maxAbove: Record<string, number> = {}
  const maxBelow: Record<string, number> = {}
  let firstPartNaturalAbove = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE
  let aboveReserveH = 0
  let bandStackH = 0

  for (const part of visibleParts) {
    let aboveH = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE
    let belowH = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
    const linePitch = divisiLinePitch(rowPartNotes(group, part), fontSize)
    let stackHalfH = 0  // tallest split note's half-stack above the baseline
    for (const note of rowPartNotes(group, part)) {
      stackHalfH = Math.max(stackHalfH, ((voiceLineCount(note) - 1) / 2) * linePitch)
      aboveH = Math.max(aboveH, noteAboveBaselineH(note, fontSize, linePitch))
      belowH = Math.max(belowH, noteBelowBaselineH(note, fontSize, linePitch))
    }
    if (belowArcParts.has(part.id)) belowH = Math.max(belowH, belowArcH(rowPartNotes(group, part), linePitch))
    // Reserved before the first-part logic below, so the band stack is pushed up past the arc too.
    if (aboveArcParts.has(part.id)) aboveH += ABOVE_ARC_RISE_H + ABOVE_ARC_BAND_GAP
    // First part reserves space above its notes for the top bands. The bar-number box shares
    // that height (it lives in the left gutter), so the reservation is the larger of the two,
    // not their sum. Bands sit at the bottom of it, the box at the top.
    if (part.id === partOrder[0]) {
      firstPartNaturalAbove = aboveH
      const firstPartBandH = resolvePartAnnotationBandH(partDepths, part.id, bandH, stackStepH, partCueExtra)
      // No first-part annotation band + a system band present: add one more
      // ANNOTATION_BAND_BOTTOM_GAP, else the system band sits too close to the notes below.
      // Not needed when a chord band sits between them: the chord band has its own bottom gap.
      const noFirstPartBandExtraGap = firstPartBandH === 0 && chordBandH === 0 && sysAnnotationBandH > 0 ? ANNOTATION_BAND_BOTTOM_GAP : 0
      // Top down: rehearsal → label → volta → system → part band → chord band → notes.
      const bandsAboveNotesH = rehearsalBandH + labelBandH + voltaBandH + sysAnnotationBandH + chordBandH +
        (firstPartBandH > 0 ? PART_ANNOTATION_TOP_GAP : noFirstPartBandExtraGap)
      bandStackH = bandsAboveNotesH + firstPartBandH
      aboveReserveH = Math.max(barNumberBoxHeight(fontSize), bandStackH)
      // Room above the first part's notes:
      // - Under a band stack: full natural height when something rises above the numeral
      //   (beams, brackets, articulations, octave dots). Keeps the barline top out of the bands.
      // - Otherwise: the numeral cap only (the bar-number box sits in the left gutter).
      // - "Rises" skips OVERLINE_BOTTOM_GAP: a plain numeral's natural height includes it unused.
      const numeralAboveH = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE + stackHalfH
      const contentRisesAboveNumeral = firstPartNaturalAbove > numeralAboveH + OVERLINE_BOTTOM_GAP
      const minAboveForBox = firstPartBandH > 0
        ? aboveReserveH - firstPartBandH + firstPartNaturalAbove
        : Math.max(
            aboveReserveH + numeralAboveH,
            bandStackH > 0 && contentRisesAboveNumeral ? aboveReserveH + firstPartNaturalAbove : 0,
          )
      aboveH = Math.max(aboveH, minAboveForBox)
    }
    maxAbove[part.id] = aboveH
    maxBelow[part.id] = belowH
  }

  return { maxAbove, maxBelow, firstPartNaturalAbove, aboveReserveH, bandStackH }
}

// ── Phase 3c: row-level positions ───────────────────────────────────────────

function computeRowPositions(
  group: RowGroup,
  visibleParts: Part[],
  partOrder: string[],
  heights: PartHeightBudgets,
  annMetrics: AnnotationBandMetrics,
  bands: TopBandHeights,
  displaySettings: Score["displaySettings"],
  rowY: number,
): RowPositions {
  const { rehearsalBandH, labelBandH, voltaBandH, chordBandH } = bands
  const { maxAbove, maxBelow, firstPartNaturalAbove, aboveReserveH, bandStackH } = heights
  const { partDepths, sysMaxDepth, sysAnnotationBandH, bandH, ascent, stackStepH, partCueExtra } = annMetrics
  const fontSize = displaySettings.fontSize
  const firstPartId = partOrder[0]

  // The first part's top region [rowY, notesTop] holds the band stack (bottom-aligned, keeping
  // its distance to the notes) and the bar-number box (top-aligned). Top down: rehearsal band,
  // key/meter label band, volta band, system annotation band, chord band, part annotation band.
  const notesTop = rowY + aboveReserveH
  const bandStackTop = notesTop - bandStackH
  const barNumberBoxTop = notesTop - aboveReserveH
  const rehearsalBandTop: number | null = rehearsalBandH > 0 ? bandStackTop : null
  const labelBandTop = bandStackTop + rehearsalBandH
  const voltaBandTop: number | null = voltaBandH > 0 ? labelBandTop + labelBandH : null
  const systemAnnotationTop: number | null = sysMaxDepth > 0
    ? labelBandTop + labelBandH + voltaBandH + ascent
    : null
  // Chord band = bottom of the band stack, directly above the notes.
  // With no band reserved, the Chord Mode cursor still draws here (no reflow on entering the mode).
  const chordBandTopEdge = notesTop - chordBandH
  const chordBandTop: number | null = chordBandH > 0 ? chordBandTopEdge + fontSize * CHORD_FONT_SCALE : null
  const chordCursorBaseline = chordBandTop ?? chordBandTopEdge - CHORD_BAND_BOTTOM_GAP

  const partTops: Record<string, number> = {}
  const partContentTops: Record<string, number> = {}
  const partBaselines: Record<string, number> = {}
  const partLyricTops: Record<string, Record<number, number>> = {}
  const partAnnotationTops: Record<string, number> = {}
  let partY = rowY
  let barlineTop = rowY

  // Position each part: partTop → [box row] → [sys band] → [part band] → baseline → content → lyric band
  for (const part of visibleParts) {
    const aboveBand = resolvePartAnnotationBandH(partDepths, part.id, bandH, stackStepH, partCueExtra)
    const isFirst = part.id === firstPartId
    // Extra padding folded into the first part's maxAbove for the bar-number box.
    const boxPad = isFirst ? maxAbove[part.id] - firstPartNaturalAbove : 0

    partTops[part.id] = partY
    // First part only: its annotation band moves up to sit above the chord band.
    const chordShift = isFirst && aboveBand > 0 ? chordBandH : 0
    partContentTops[part.id] = partY + boxPad - chordShift
    if (aboveBand > 0) {
      partAnnotationTops[part.id] = partY + boxPad + ascent - chordShift
    }
    partBaselines[part.id] = partY + maxAbove[part.id] + aboveBand
    if (isFirst) {
      barlineTop = partY + boxPad + aboveBand
    }

    const contentBottom = partBaselines[part.id] + maxBelow[part.id]
    let lyricBandH = 0
    const verseHasContentInRow = (lyricLine: LyricLine): boolean =>
      rowPartNotes(group, part).some((note) => {
        const syl = lyricLine.syllables[note.id]
        return syl != null && (syl.text !== "" || !!syl.connector)
      })
    // hideEmptyVerses: each verse is reserved only if it has content in this row.
    // Off (or falsy): all-or-nothing — reserve every verse as soon as any one of them
    // has content in this row, matching the pre-toggle behavior.
    const versesWithContent: number[] = part.hideEmptyVerses
      ? part.lyricLines.reduce<number[]>((acc, lyricLine, verseIndex) => {
          if (verseHasContentInRow(lyricLine)) acc.push(verseIndex)
          return acc
        }, [])
      : part.lyricLines.some(verseHasContentInRow)
        ? part.lyricLines.map((_, verseIndex) => verseIndex)
        : []
    if (versesWithContent.length > 0) {
      const lineHeight = lyricLineHeight(resolveLyricFontSize(displaySettings))
      const firstBaselineGap = lyricFirstBaselineGap(resolveLyricFontSize(displaySettings))
      const verseTops: Record<number, number> = {}
      versesWithContent.forEach((verseIndex, slot) => {
        verseTops[verseIndex] = contentBottom + firstBaselineGap + slot * lineHeight
      })
      partLyricTops[part.id] = verseTops
      lyricBandH = firstBaselineGap + (versesWithContent.length - 1) * lineHeight + LYRIC_BAND_BOTTOM_PAD
    }
    partY = contentBottom + lyricBandH + displaySettings.lineSpacing
  }

  return {
    partTops,
    partContentTops,
    partBaselines,
    partLyricTops,
    partAnnotationTops,
    barlineTop,
    bandStackTop,
    barNumberBoxTop,
    systemAnnotationTop,
    voltaBandTop,
    rehearsalBandTop,
    labelBandTop,
    chordBandTop,
    chordCursorBaseline,
    rowContentBottom: partY - displaySettings.lineSpacing,  // drop the last inter-part gap
  }
}

// ── Phase 4: build MeasureLayout with absolute coordinates ──────────────────

function buildMeasureLayout(
  pm: PrelimMeasure,
  visibleParts: Part[],
  partBaselines: Record<string, number>,
  linePitchByPart: Record<string, number>,
  measureX: number,
  displaySettings: Score["displaySettings"],
): MeasureLayout {
  if (pm.isCollapsedBlock) {
    return {
      measureIndex: pm.measureIndex,
      x: measureX,
      width: pm.width,
      tickSlots: [],
      noteLayouts: {},
      division: pm.division,
      isCollapsedBlock: true,
      collapsedCount: pm.collapsedCount,
    }
  }

  const noteLayouts: Record<string, NoteLayout> = {}

  // Build a map from tickOffset to slot
  const slotByTick = new Map<number, TickSlot>()
  for (const slot of pm.tickSlots) slotByTick.set(slot.tickOffset, slot)

  // For each visible part, for each note, compute NoteLayout
  for (const part of visibleParts) {
    const m = part.measures[pm.measureIndex]
    if (!m) continue
    // noteBaselineY = the part's numeral baseline (includes any annotation band shift)
    const partBaselineY = partBaselines[part.id]
    const linePitch = linePitchByPart[part.id]

    for (const note of m.notes) {
      const info = pm.noteTickMap.get(note.id)
      if (!info) continue

      // Only voice-1 notes have slots; voice-2+ notes piggyback on the same slot
      const slot = slotByTick.get(info.tickOffset)
      if (!slot) continue
      const absSlotX = measureX + slot.x
      const absNoteX = absSlotX + slot.width / 2

      // Split notes stack centred on the part baseline; line 1 (the note's own pitch) is the top one.
      const lineCount = voiceLineCount(note)
      const lineYs = Array.from({ length: lineCount }, (_, i) => divisiLineY(partBaselineY, i, lineCount, linePitch))
      noteLayouts[note.id] = {
        noteId: note.id,
        tickOffset: info.tickOffset,
        x: absNoteX,
        y: lineYs[0],
        topY: noteVisualTopY(lineYs[0], note.octave ?? 0, displaySettings.fontSize),
        lineYs,
        bottomY: lineYs[lineCount - 1],
        linePitch,
        slotX: absSlotX,
        slotWidth: slot.width,
        partId: part.id,
        measureIndex: pm.measureIndex,
        voice: note.voice,
        overlineCount: OVERLINE_COUNT[note.duration],
      }
    }
  }

  return {
    measureIndex: pm.measureIndex,
    x: measureX,
    width: pm.width,
    tickSlots: pm.tickSlots,
    noteLayouts,
    division: pm.division,
    ...(pm.piece ? { piece: pm.piece } : {}),
  }
}

// ── computeLayout ────────────────────────────────────────────────────────────

export function computeLayout(
  score: Score,
  canvasWidth: number,
  measureText: MeasureTextFn = defaultMeasureText,
  viewMode: ViewMode = "page",
): LayoutPlan {
  const { displaySettings } = score
  const visibleParts = score.parts.filter((p) => p.visible)
  const partOrder = visibleParts.map((p) => p.id)
  const numMeasures = measureCount(score)

  // Margins are stored in mm; converted to px once here, then read from plan.marginsPx everywhere else.
  const marginsPx = {
    top: displaySettings.margins.top * PX_PER_MM,
    right: displaySettings.margins.right * PX_PER_MM,
    bottom: displaySettings.margins.bottom * PX_PER_MM,
    left: displaySettings.margins.left * PX_PER_MM,
  }

  const headerH = estimateHeaderHeight(score)
  const runningHeadH = estimateRunningHeadHeight(score)
  // Pageless = one page of unbounded height. Infinity means the overflow check never trips.
  const pageHeightPx = viewMode === "pageless" ? Number.POSITIVE_INFINITY : PAGE_PIXEL_SIZES[displaySettings.pageSize].height

  // Bar numbers off = box occupies no horizontal space it doesn't draw.
  const labelColWidth = displaySettings.voiceLabelWidth + (displaySettings.showBarNumbers ? BAR_NUMBER_BOX_WIDTH : 0)
  const maxRowWidth = canvasWidth - marginsPx.left - marginsPx.right - labelColWidth

  const prelimMeasures = buildPrelimMeasures(score, visibleParts, numMeasures, measureText)
  const invalidMeasures = computeInvalidMeasures(score, visibleParts, prelimMeasures)
  const pieces = splitAtMidBarBreaks(prelimMeasures, score)
  const rowGroups = packMeasuresIntoRows(pieces, score.lineBreaks, score.pageBreaks, score.measuresPerRow, maxRowWidth, hasPickup(score))

  // Whole-score noteId → order key, needed before Phase 4's pixel geometry exists.
  const noteOrderMap = new Map<string, number>()
  for (const pm of prelimMeasures) {
    for (const [noteId, info] of pm.noteTickMap) {
      noteOrderMap.set(noteId, noteOrderKey(pm.measureIndex, info.tickOffset))
    }
  }

  const belowArcSpans = collectBelowArcSpans(score)
  const aboveSlurSpans = collectAboveSlurSpans(score)

  // p===0 is guarded explicitly: 0 * Infinity is NaN in JS, not 0.
  function pageContentTop(p: number): number {
    return (p === 0 ? 0 : p * pageHeightPx) + marginsPx.top + (p === 0 ? headerH : runningHeadH)
  }
  function pageContentBottom(p: number): number {
    return (p === 0 ? pageHeightPx : (p + 1) * pageHeightPx) - marginsPx.bottom
  }

  const forcedPageBreakSet = new Set(score.pageBreaks)
  const rows: RowLayout[] = []
  let rowY = pageContentTop(0)
  let pageIndex = 0

  for (let ri = 0; ri < rowGroups.length; ri++) {
    const group = rowGroups[ri]
    const contentX = marginsPx.left + labelColWidth
    const groupMeasureIdxs = new Set(group.measures.map((pm) => pm.measureIndex))
    const firstPm = group.measures[0]
    const rowRange = rowRangeOf(group)

    const annMetrics = computeAnnotationBandMetrics(
      score.annotations,
      groupMeasureIdxs,
      displaySettings.fontSize,
      noteOrderMap,
      rowRange,
    )
    // Marks anchored to a bar's start (rehearsal) draw over its head, never its tail.
    const startingMeasureIdxs = new Set(group.measures.filter((pm) => pm.piece?.role !== "tail").map((pm) => pm.measureIndex))
    const bands: TopBandHeights = {
      rehearsalBandH: computeRehearsalBandH(score, startingMeasureIdxs, displaySettings.fontSize),
      labelBandH: computeLabelBandH(score, group, displaySettings.fontSize),
      voltaBandH: computeVoltaBandH(score, group, displaySettings.fontSize),
      chordBandH: computeChordBandH(group, displaySettings.fontSize),
    }
    // Hiding is vertical only: packing and widths above used every visible part; from here on
    // this row's own part set drives positions and the first-part anchors.
    const rowParts = computeRowPartSet(score, visibleParts, ri, rowRange, noteOrderMap)
    const rowPartOrder = rowParts.map((p) => p.id)
    const belowArcParts = partsWithBelowArcs(belowArcSpans, noteOrderMap, rowRange)
    const aboveArcParts = partsWithBelowArcs(aboveSlurSpans, noteOrderMap, rowRange)
    const heights = computePartHeightBudgets(group, rowParts, rowPartOrder, annMetrics, bands, displaySettings, belowArcParts, aboveArcParts)

    // computeRowPositions is additive in rowY, so a y=0 trial call gives the row's true
    // height before we know where it'll land.
    const trialPositions = computeRowPositions(group, rowParts, rowPartOrder, heights, annMetrics, bands, displaySettings, 0)
    const thisRowH = trialPositions.rowContentBottom + LYRIC_BOTTOM_PAD

    if (viewMode !== "pageless") {
      const atPageTop = Math.abs(rowY - pageContentTop(pageIndex)) < 0.01
      // A tail takes its page break from the mid-bar break; the bar's own page break applies to the head.
      const forcedBreak = firstPm.piece?.role === "tail"
        ? firstPm.piece.kind === "page"
        : forcedPageBreakSet.has(firstPm.measureIndex)
      // Skip the overflow check at a page's content top — an oversize row gets placed once
      // and allowed to overflow, never bounced to another page.
      if (!atPageTop && (forcedBreak || rowY + thisRowH > pageContentBottom(pageIndex))) {
        pageIndex += 1
        rowY = pageContentTop(pageIndex)
      }
    }

    const positions = computeRowPositions(group, rowParts, rowPartOrder, heights, annMetrics, bands, displaySettings, rowY)
    const { rowContentBottom, partBaselines } = positions

    const linePitchByPart: Record<string, number> = {}
    for (const part of rowParts) linePitchByPart[part.id] = divisiLinePitch(rowPartNotes(group, part), displaySettings.fontSize)

    const measureLayouts: MeasureLayout[] = []
    let measureX = contentX
    for (const pm of group.measures) {
      measureLayouts.push(buildMeasureLayout(pm, rowParts, partBaselines, linePitchByPart, measureX, displaySettings))
      measureX += pm.width
    }

    rows.push({
      rowIndex: ri,
      pageIndex,
      y: rowY,
      height: thisRowH,
      measures: measureLayouts,
      partOrder: rowPartOrder,
      partTops: positions.partTops,
      partContentTops: positions.partContentTops,
      partBaselines: positions.partBaselines,
      partLyricTops: positions.partLyricTops,
      partAnnotationTops: positions.partAnnotationTops,
      systemAnnotationTop: positions.systemAnnotationTop,
      voltaBandTop: positions.voltaBandTop,
      rehearsalBandTop: positions.rehearsalBandTop,
      labelBandTop: positions.labelBandTop,
      chordBandTop: positions.chordBandTop,
      chordCursorBaseline: positions.chordCursorBaseline,
      barlineTop: positions.barlineTop,
      bandStackTop: positions.bandStackTop,
      barNumberBoxTop: positions.barNumberBoxTop,
      contentX,
      rowContentBottom,
    })

    rowY += thisRowH + displaySettings.rowSpacing
  }

  const pageCount = viewMode === "pageless" ? 1 : pageIndex + 1
  const canvasHeight = viewMode === "pageless" ? rowY + marginsPx.bottom : pageCount * pageHeightPx

  const pages: PageLayout[] = []
  for (let p = 0; p < pageCount; p++) {
    const pageHeight = viewMode === "pageless" ? canvasHeight : pageHeightPx
    pages.push({
      pageIndex: p,
      y: p * pageHeight,
      width: canvasWidth,
      height: pageHeight,
      rows: rows.filter((r) => r.pageIndex === p),
    })
  }

  return {
    pages,
    canvasWidth,
    canvasHeight,
    partOrder,
    headerHeight: headerH,
    runningHeadHeight: runningHeadH,
    marginsPx,
    invalidMeasures,
  }
}

// ── assertTickAlignment ──────────────────────────────────────────────────────

export function assertTickAlignment(plan: LayoutPlan): void {
  for (const row of flattenRows(plan)) {
    for (const measure of row.measures) {
      // Collect all noteLayouts for this measure, group by tickOffset
      const byTick = new Map<number, number[]>()  // tickOffset → list of x values
      for (const nl of Object.values(measure.noteLayouts)) {
        if (!byTick.has(nl.tickOffset)) byTick.set(nl.tickOffset, [])
        byTick.get(nl.tickOffset)!.push(nl.x)
      }
      for (const [tick, xs] of byTick) {
        const first = xs[0]
        for (const x of xs) {
          if (Math.abs(x - first) > 0.01) {
            throw new Error(
              `Tick alignment violation at measure ${measure.measureIndex}, tick ${tick}: ` +
              `x values diverge (${first} vs ${x})`
            )
          }
        }
      }
    }
  }
}

