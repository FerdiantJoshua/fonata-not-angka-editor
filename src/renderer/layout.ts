import type { Score, Note, Part, Annotation } from "@/src/model"
import { computeNoteTicks, effectiveTimeSignatures } from "@/src/model/accessors"
import {
  DEFAULT_DIVISION,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
  BAR_NUMBER_BOX_HEIGHT_EXTRA,
  BAR_NUMBER_BOX_TOP_MARGIN,
  OVERLINE_COUNT,
} from "@/src/model"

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
  topY: number     // absolute SVG y (top of visual content: numeral cap + octave dots)
  slotX: number    // absolute SVG x (left edge of slot)
  slotWidth: number
  partId: string
  measureIndex: number
  voice: number
  overlineCount: number
}

export interface MeasureLayout {
  measureIndex: number
  x: number        // absolute SVG x (left edge of measure)
  width: number    // total measure width (MEASURE_LEFT_PAD + sum of slot widths)
  tickSlots: TickSlot[]
  noteLayouts: Record<string, NoteLayout>  // noteId → NoteLayout
  division: number
  // Multi-rest collapse (M7): when set, this entry stands in for `collapsedCount` consecutive
  // real measures starting at `measureIndex` (all rest-only, per the multi-rest-collapse
  // capability's precondition). It carries no TickSlots/noteLayouts — the barline pass draws
  // it as a single fixed-width block using x/width above.
  isCollapsedBlock?: boolean
  collapsedCount?: number
}

export interface RowLayout {
  rowIndex: number
  y: number              // absolute SVG y (top of row)
  height: number         // total height including all parts + lyric lines + spacing
  measures: MeasureLayout[]
  partTops: Record<string, number>      // partId → absolute SVG y (top of part's allocated space)
  partContentTops: Record<string, number> // partId → absolute SVG y of the part's visual content top (its annotation band + note content). For the first part this excludes the bar-number box row and the system annotation band, unlike partTops.
  partBaselines: Record<string, number> // partId → absolute SVG y of the numeral baseline
  partLyricTops: Record<string, number> // partId → absolute SVG y baseline of that part's verse 0 (verse v = + v*LYRIC_LINE_H). Absent for parts with no lyric lines.
  partAnnotationTops: Record<string, number> // partId → absolute SVG y baseline of that part's annotation band (M5). Absent for parts with no annotations in the row.
  systemAnnotationTop: number | null  // absolute SVG y of the topmost annotation's baseline in the system band, right below barNumberBoxBottom (M5). null when the row has no partId:null annotations.
  barlineTop: number     // absolute SVG y where barlines start (below bar-number-box padding, above first-part note content)
  barNumberBoxBottom: number  // absolute SVG y of the bottom of the bar-number box row; use for key-change label placement
  contentX: number       // absolute SVG x where measures begin (after label + bar-number box)
  rowContentBottom: number  // absolute SVG y of the bottom of the last part's content (for barlines)
}

export interface LayoutPlan {
  rows: RowLayout[]
  canvasWidth: number
  canvasHeight: number
  partOrder: string[]   // visible partIds in display order
  headerHeight: number  // height reserved for score header
  invalidMeasures: Set<string>  // `${partId}:${measureIndex}` pairs whose voice-1 notes don't sum to the measure's expected tick total (M6)
}

// ── Internal pipeline types ─────────────────────────────────────────────────

interface PrelimMeasure {
  measureIndex: number
  width: number
  tickSlots: TickSlot[]
  division: number
  noteTickMap: Map<string, { tickOffset: number; voice: number; partId: string }>
  isCollapsedBlock?: boolean
  collapsedCount?: number
}

// Fixed width for a collapsed multi-rest block — on the order of two base measure widths.
export const COLLAPSED_BLOCK_WIDTH = BASE_NOTE_WIDTH * 3 + MEASURE_LEFT_PAD + MEASURE_RIGHT_PAD

interface RowGroup {
  measures: PrelimMeasure[]
}

interface AnnotationBandMetrics {
  partDepths: Record<string, number>  // partId → max annotation stack depth in this row
  sysMaxDepth: number                 // max stack depth for system-band (partId:null) annotations
  sysAnnotationBandH: number          // total height of the system annotation band (0 if none)
  bandH: number                       // base single-slot band height (annFontSize + bottom gap)
  ascent: number                      // baseline offset from band top (= annFontSize)
  stackStepH: number                  // height reserved per additional stacked annotation
}

interface PartHeightBudgets {
  maxAbove: Record<string, number>        // partId → max px above baseline needed in this row
  maxBelow: Record<string, number>        // partId → max px below baseline needed in this row
  firstPartNaturalAbove: number           // maxAbove for the first part before box-clearance adjustment
}

interface RowPositions {
  partTops: Record<string, number>
  partContentTops: Record<string, number>
  partBaselines: Record<string, number>
  partLyricTops: Record<string, number>
  partAnnotationTops: Record<string, number>
  barlineTop: number
  barNumberBoxBottom: number
  systemAnnotationTop: number | null
  rowContentBottom: number
}

// ── Numeral geometry helpers ─────────────────────────────────────────────────

// Approximate cap height of a numeral glyph above its baseline.
// Used by both the layout engine (to size rows) and the note/articulation renderers.
export function numeralCapH(fontSize: number): number { return fontSize * 0.75 }

// ── Duration helpers ────────────────────────────────────────────────────────
// Tick arithmetic lives in the shared model module (src/model/accessors/ticks.ts);
// re-exported here because the layout pipeline is this function's main consumer.

export { computeNoteTicks }

// ── computeDivision ─────────────────────────────────────────────────────────

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}
function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b
}

export function computeDivision(notes: Note[]): number {
  let div = DEFAULT_DIVISION
  for (const note of notes) {
    if (note.tuplet !== null) {
      div = lcm(div, note.tuplet.ratio.actual)
    }
  }
  return div
}

// ── Text measurement ────────────────────────────────────────────────────────

export type MeasureTextFn = (text: string, fontSize: number) => number

const CANVAS_MEASURE_FONT_SCALE = 0.85  // font size fraction for canvas text width measurement
const CHAR_WIDTH_ESTIMATE_RATIO = 0.55  // fallback char-width estimate as fraction of fontSize

function defaultMeasureText(text: string, fontSize: number): number {
  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.font = `${Math.round(fontSize * CANVAS_MEASURE_FONT_SCALE)}px sans-serif`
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
// These constants approximate the vertical space header-renderer.tsx actually draws
// into (title, subtitle, attribution, key/time/tempo lines). They are a height
// *budget*, not shared drawing coordinates — keep them in sync with that renderer
// when its vertical rhythm changes.

const HEADER_TITLE_FONT_SCALE = 2.2      // title block height as a fontSize multiple
const HEADER_TITLE_GAP = 12              // px — initial top pad + gap after title
const HEADER_SUBTITLE_FONT_SCALE = 1.4
const HEADER_SUBTITLE_GAP = 6
const HEADER_ATTRIBUTION_FONT_SCALE = 0.9  // composer/lyricist/arranger line
const HEADER_KEYLINE_FONT_SCALE = 1.2      // key/time/tempo line
const HEADER_KEYLINE_GAP = 8
const HEADER_BOTTOM_GAP = 10             // px — gap before the first row

function estimateHeaderHeight(score: Score): number {
  const fontSize = score.displaySettings.fontSize
  let h = fontSize * HEADER_TITLE_FONT_SCALE + HEADER_TITLE_GAP
  if (score.subtitle) h += fontSize * HEADER_SUBTITLE_FONT_SCALE + HEADER_SUBTITLE_GAP
  if (score.lyricist || score.composer || score.arranger) h += fontSize * HEADER_ATTRIBUTION_FONT_SCALE
  h += fontSize * HEADER_KEYLINE_FONT_SCALE + HEADER_KEYLINE_GAP
  h += HEADER_BOTTOM_GAP
  return Math.ceil(h)
}

// ── Note vertical geometry ────────────────────────────────────────────────────

export const SLUR_CLEARANCE_GAP = 4     // px gap between note top content and slur arc endpoint
export const ARC_STROKE_THICKNESS = 1  // px stroke width of slur/tie arcs
export const SLUR_BAND_HEIGHT = 24     // total px reserved above note content for slur arcs per row

const NOTE_TOP_CLEARANCE = 4      // px gap between numeral cap and the note's visual top boundary
const NOTE_BOTTOM_CLEARANCE = 4   // px gap below numeral baseline for descenders and layout comfort
const OCTAVE_DOT_STEP = 5         // px per additional octave level (stacked dot spacing)
const OCTAVE_BELOW_EXTRA = 4      // px extra clearance for the sub-baseline octave dot zone
const MIN_SLOT_WIDTH = 4          // px — tick slots are never narrower than this
const TUPLET_HEIGHT_ABOVE_OVERLINES = 8   // px — tuplet bracket budget when overlines are present
const TUPLET_HEIGHT_NO_OVERLINES = 12     // px — tuplet bracket budget when no overlines
const ARTICULATION_ABOVE_GAP = 2   // px — layout gap above overlines before first articulation
const ARTICULATION_STEP_H = 8      // px — layout height reserved per articulation symbol
export const ANNOTATION_FONT_SCALE = 0.85   // annotation text size relative to score fontSize (shared with renderer)
export const ANNOTATION_STACK_STEP_EXTRA = 2  // px added to annotation font size per stacked slot (shared with annotation-renderer)
const ANNOTATION_BAND_BOTTOM_GAP = 6        // px gap below annotation text before the next content
const PART_ANNOTATION_TOP_GAP = 4           // px gap between bar-number box bottom and the first part's annotation band top
export const KEY_CHANGE_FONT_SCALE = 0.75   // key/meter-change label text size relative to score fontSize (shared with header-renderer)
const LABEL_BAND_BOTTOM_GAP = 4             // px gap below a key/meter-change label before note content
export const LYRIC_LINE_H = 14            // px — height per lyric text line (verse spacing)
export const LYRIC_FIRST_BASELINE_GAP = 12 // px — gap from a part's content bottom to verse-0 baseline; also used by the M7.5-fix transient draft overlay (design D7)
const LYRIC_BAND_BOTTOM_PAD = 4           // px — descender pad below the last verse of a part
const LYRIC_BOTTOM_PAD = 8                // px — inter-row padding at the bottom of each row

export const OVERLINE_BOTTOM_GAP = 3   // px gap between note-y to the bottom-most overline
export const OVERLINE_STROKE_WIDTH = 1
export const OVERLINE_INTER_GAP = 2

// Canonical formula for the top of a note's visual content above its baseline.
// Accounts for the numeral cap height, a clearance gap, and octave dot height.
// This is THE single source of truth for groupTopY used by the overline renderer.
export function noteVisualTopY(noteBaseline: number, octave: number, fontSize: number): number {
  const topY = noteBaseline - numeralCapH(fontSize) - NOTE_TOP_CLEARANCE
  if (octave <= 0) return topY
  return topY - (octave - 1) * OCTAVE_DOT_STEP
}

// Total pixel height above the numeral baseline a note requires, including overlines,
// tuplet brackets, and articulation symbols. Used by computeLayout to size rows.
function noteAboveBaselineH(note: Note, fontSize: number): number {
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
  return h
}

// Total pixel height below the numeral baseline a note requires.
function noteBelowBaselineH(note: Note, fontSize: number): number {
  const octave = note.octave ?? 0
  let h = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
  if (octave < 0) h += OCTAVE_BELOW_EXTRA + (-octave - 1) * OCTAVE_DOT_STEP  // octave dots below
  return h
}

// ── Phase 1: build per-measure tick slots ────────────────────────────────────

function buildPrelimMeasures(
  visibleParts: Part[],
  numMeasures: number,
  displaySettings: Score["displaySettings"],
  measureText: MeasureTextFn,
): PrelimMeasure[] {
  const syllableWidthCache = new Map<string, number>()
  function getSyllableWidth(text: string): number {
    if (!syllableWidthCache.has(text)) {
      syllableWidthCache.set(text, measureText(text, displaySettings.fontSize * CANVAS_MEASURE_FONT_SCALE))
    }
    return syllableWidthCache.get(text)!
  }

  const result: PrelimMeasure[] = []

  for (let mi = 0; mi < numMeasures; mi++) {
    // Collapsed multi-rest group: collapseMeasures sets `collapsed`/`collapseGroupSize`
    // uniformly across every part, so any visible part's measure reflects the group state.
    const headMeasure = visibleParts[0]?.measures[mi]
    if (headMeasure?.collapsed) {
      if (headMeasure.collapseGroupSize !== null) {
        const count = headMeasure.collapseGroupSize
        result.push({
          measureIndex: mi,
          width: COLLAPSED_BLOCK_WIDTH,
          tickSlots: [],
          division: DEFAULT_DIVISION,
          noteTickMap: new Map(),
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
          const w = getSyllableWidth(syl.text)
          const existing = lyricWidthAtTick.get(info.tickOffset) ?? 0
          lyricWidthAtTick.set(info.tickOffset, Math.max(existing, w))
        }
      }
    }

    // Build tick slots
    const tickSlots: TickSlot[] = []
    let relX = MEASURE_LEFT_PAD
    for (const tick of sortedTicks) {
      const notesHere = notesAtTick.get(tick) ?? []
      let minW = 0
      for (const { note } of notesHere) {
        minW = Math.max(minW, slotMinWidth(note, displaySettings.fontSize))
      }
      const lyricW = lyricWidthAtTick.get(tick) ?? 0
      const slotW = Math.max(minW, lyricW, MIN_SLOT_WIDTH)
      tickSlots.push({ tickOffset: tick, x: relX, width: slotW })
      relX += slotW
    }

    result.push({
      measureIndex: mi,
      width: relX + MEASURE_RIGHT_PAD,
      tickSlots,
      division,
      noteTickMap,
    })
  }

  return result
}

// ── Phase 1b: measure duration validation (M6) ──────────────────────────────

// Walks each part's timeSignatureChange marks (score-wide SSOT is duplicated across
// parts) to find the meter in effect at every measure, and flags (part, measure)
// pairs whose voice-1 notes don't sum to that meter's expected tick total.
function computeInvalidMeasures(
  score: Score,
  visibleParts: Part[],
  prelimMeasures: PrelimMeasure[],
): Set<string> {
  const invalid = new Set<string>()
  const tsPerMeasure = effectiveTimeSignatures(score)

  for (const pm of prelimMeasures) {
    const timeSignature = tsPerMeasure[pm.measureIndex] ?? score.timeSignature
    if (pm.isCollapsedBlock) continue  // all-rest by precondition — never worth flagging
    const expectedTicks = timeSignature.numerator * (4 * pm.division / timeSignature.denominator)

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

// ── Phase 2: pack measures into rows ────────────────────────────────────────

// A lineBreaks entry pointing inside a collapsed group is treated as pointing at the
// group's first measure — the block is atomic and can only break before its start.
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
  measuresPerRow: number,
  maxRowWidth: number,
): RowGroup[] {
  const rowGroups: RowGroup[] = []
  let currentGroup: PrelimMeasure[] = []
  let currentGroupWidth = 0
  const lineBreakSet = new Set(lineBreaks)

  for (let mi = 0; mi < prelimMeasures.length; mi++) {
    const pm = prelimMeasures[mi]

    // Forced line break
    if (pmHasForcedBreak(pm, lineBreakSet) && currentGroup.length > 0) {
      rowGroups.push({ measures: currentGroup })
      currentGroup = []
      currentGroupWidth = 0
    }

    // (a) Hard cap: before appending
    if (currentGroup.length === measuresPerRow) {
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

function computeAnnotationBandMetrics(
  annotations: Annotation[],
  groupMeasureIdxs: Set<number>,
  fontSize: number,
): AnnotationBandMetrics {
  const annFontSize = fontSize * ANNOTATION_FONT_SCALE
  const bandH = annFontSize + ANNOTATION_BAND_BOTTOM_GAP
  const ascent = annFontSize
  const stackStepH = annFontSize + ANNOTATION_STACK_STEP_EXTRA

  // Per-part max stack depth
  const partDepths: Record<string, number> = {}
  {
    const groupCount = new Map<string, number>()
    for (const a of annotations) {
      if (!groupMeasureIdxs.has(a.measureIndex) || a.partId === null) continue
      const key = `${a.partId}:${a.measureIndex}:${a.noteId ?? ""}`
      groupCount.set(key, (groupCount.get(key) ?? 0) + 1)
    }
    for (const [key, count] of groupCount) {
      const pid = key.slice(0, key.indexOf(":"))
      partDepths[pid] = Math.max(partDepths[pid] ?? 0, count)
    }
  }

  // System-band (partId:null) max stack depth
  let sysMaxDepth = 0
  {
    const groupCount = new Map<string, number>()
    for (const a of annotations) {
      if (!groupMeasureIdxs.has(a.measureIndex) || a.partId !== null) continue
      const key = `${a.measureIndex}:${a.noteId ?? ""}`
      groupCount.set(key, (groupCount.get(key) ?? 0) + 1)
    }
    for (const [, count] of groupCount) {
      sysMaxDepth = Math.max(sysMaxDepth, count)
    }
  }

  const sysAnnotationBandH = sysMaxDepth === 0
    ? 0
    : bandH + (sysMaxDepth - 1) * stackStepH

  return { partDepths, sysMaxDepth, sysAnnotationBandH, bandH, ascent, stackStepH }
}

// ── Phase 3a2: key/meter-change label band height ───────────────────────────
// Conditional per-row label band (design D8, spec §4.5): rows containing a key-change or
// time-signature-change label reserve height for it; label-free rows get 0 (pixel-identical
// to before this band existed). One shared band serves both label kinds — they already
// render side-by-side on one baseline (header-renderer's renderKeyChangeLabels).

function groupHasChangeLabel(score: Score, group: RowGroup): boolean {
  const source = score.parts[0]
  if (!source) return false
  for (const pm of group.measures) {
    if (pm.isCollapsedBlock) continue
    const m = source.measures[pm.measureIndex]
    if (m?.keyChange || m?.timeSignatureChange) return true
  }
  return false
}

function computeLabelBandH(score: Score, group: RowGroup, fontSize: number): number {
  return groupHasChangeLabel(score, group) ? fontSize * KEY_CHANGE_FONT_SCALE + LABEL_BAND_BOTTOM_GAP : 0
}

// Effective annotation band height for a single part (0 when no annotations in row).
function resolvePartAnnotationBandH(
  partDepths: Record<string, number>,
  partId: string,
  bandH: number,
  stackStepH: number,
): number {
  const depth = partDepths[partId] ?? 0
  return depth === 0 ? 0 : bandH + (depth - 1) * stackStepH
}

// ── Phase 3b: per-part height budgets ───────────────────────────────────────

function computePartHeightBudgets(
  group: RowGroup,
  visibleParts: Part[],
  partOrder: string[],
  annMetrics: AnnotationBandMetrics,
  labelBandH: number,
  displaySettings: Score["displaySettings"],
): PartHeightBudgets {
  const { partDepths, sysAnnotationBandH, bandH, stackStepH } = annMetrics
  const fontSize = displaySettings.fontSize

  const maxAbove: Record<string, number> = {}
  const maxBelow: Record<string, number> = {}
  let firstPartNaturalAbove = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE

  for (const part of visibleParts) {
    let aboveH = numeralCapH(fontSize) + NOTE_TOP_CLEARANCE
    let belowH = (fontSize - numeralCapH(fontSize)) + NOTE_BOTTOM_CLEARANCE
    for (const pm of group.measures) {
      if (pm.isCollapsedBlock) continue  // no note content renders inside a collapsed block
      const m = part.measures[pm.measureIndex]
      if (!m) continue
      for (const note of m.notes) {
        aboveH = Math.max(aboveH, noteAboveBaselineH(note, fontSize))
        belowH = Math.max(belowH, noteBelowBaselineH(note, fontSize))
      }
    }
    // First part: reserve space so the bar number box sits above note visual content.
    // When the first part has annotations, the annotation band must sit entirely BELOW
    // barNumberBoxBottom (not inside the box), so we compute minAboveForBox to push the
    // note baseline far enough that barNumberBoxBottom + bandH + gap + noteAbove fits.
    // labelBandH (design D8) sits between barNumberBoxBottom and the system annotation
    // band — key/meter-change labels always clear the box, and the system band (if also
    // present) shifts down below the label band, same conditional-reservation pattern.
    if (part.id === partOrder[0]) {
      firstPartNaturalAbove = aboveH
      const barNumBoxBottom = fontSize + BAR_NUMBER_BOX_HEIGHT_EXTRA + BAR_NUMBER_BOX_TOP_MARGIN
      const firstPartBandH = resolvePartAnnotationBandH(partDepths, part.id, bandH, stackStepH)
      const minAboveForBox = firstPartBandH > 0
        // System band sits below box; part band sits below system band
        ? barNumBoxBottom + labelBandH + sysAnnotationBandH + PART_ANNOTATION_TOP_GAP + firstPartNaturalAbove
        : barNumBoxBottom + labelBandH + sysAnnotationBandH + numeralCapH(fontSize) + NOTE_TOP_CLEARANCE
      aboveH = Math.max(aboveH, minAboveForBox)
    }
    maxAbove[part.id] = aboveH
    maxBelow[part.id] = belowH
  }

  return { maxAbove, maxBelow, firstPartNaturalAbove }
}

// ── Phase 3c: row-level positions ───────────────────────────────────────────

function computeRowPositions(
  group: RowGroup,
  visibleParts: Part[],
  partOrder: string[],
  heights: PartHeightBudgets,
  annMetrics: AnnotationBandMetrics,
  displaySettings: Score["displaySettings"],
  rowY: number,
): RowPositions {
  const { maxAbove, maxBelow, firstPartNaturalAbove } = heights
  const { partDepths, sysMaxDepth, sysAnnotationBandH, bandH, ascent, stackStepH } = annMetrics
  const fontSize = displaySettings.fontSize
  const firstPartId = partOrder[0]

  const barNumberBoxBottom = rowY + BAR_NUMBER_BOX_TOP_MARGIN + fontSize + BAR_NUMBER_BOX_HEIGHT_EXTRA
  // System annotation band sits immediately below barNumberBoxBottom; systemAnnotationTop is
  // the topmost annotation's baseline (= barNumberBoxBottom + annotationAscent).
  const systemAnnotationTop: number | null = sysMaxDepth > 0
    ? barNumberBoxBottom + ascent
    : null

  const partTops: Record<string, number> = {}
  const partContentTops: Record<string, number> = {}
  const partBaselines: Record<string, number> = {}
  const partLyricTops: Record<string, number> = {}
  const partAnnotationTops: Record<string, number> = {}
  let partY = rowY
  let barlineTop = rowY

  // Position each part: partTop → [box row] → [sys band] → [part band] → baseline → content → lyric band
  for (const part of visibleParts) {
    const aboveBand = resolvePartAnnotationBandH(partDepths, part.id, bandH, stackStepH)
    const isFirst = part.id === firstPartId
    // Extra padding folded into the first part's maxAbove for the bar-number box.
    const boxPad = isFirst ? maxAbove[part.id] - firstPartNaturalAbove : 0

    partTops[part.id] = partY
    // Visual content top: below the bar-number box row + system band (folded into boxPad
    // for the first part; boxPad is 0 for all other parts). This is where the part's own
    // annotation band starts when present, else the top of the note content zone.
    partContentTops[part.id] = partY + boxPad
    if (aboveBand > 0) {
      // Annotation baseline of the first (topmost) stacked annotation.
      partAnnotationTops[part.id] = partY + boxPad + ascent
    }
    // The band pushes the note baseline (and everything below) down by aboveBand.
    partBaselines[part.id] = partY + maxAbove[part.id] + aboveBand
    if (isFirst) {
      // Barlines start below the box row + the first part's annotation band.
      barlineTop = partY + boxPad + aboveBand
    }

    const contentBottom = partBaselines[part.id] + maxBelow[part.id]
    // Reserve a lyric band directly under this part's notes (M4 per-part bands).
    const verseCount = part.lyricLines.length
    let lyricBandH = 0
    if (verseCount > 0) {
      const hasLyricsInRow = part.lyricLines.some((lyricLine) =>
        group.measures.some((pm) => {
          if (pm.isCollapsedBlock) return false
          const m = part.measures[pm.measureIndex]
          if (!m) return false
          return m.notes.some((note) => {
            const syl = lyricLine.syllables[note.id]
            return syl != null && (syl.text !== "" || !!syl.connector)
          })
        })
      )
      if (hasLyricsInRow) {
        partLyricTops[part.id] = contentBottom + LYRIC_FIRST_BASELINE_GAP
        lyricBandH = LYRIC_FIRST_BASELINE_GAP + (verseCount - 1) * LYRIC_LINE_H + LYRIC_BAND_BOTTOM_PAD
      }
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
    barNumberBoxBottom,
    systemAnnotationTop,
    rowContentBottom: partY - displaySettings.lineSpacing,  // drop the last inter-part gap
  }
}

// ── Phase 4: build MeasureLayout with absolute coordinates ──────────────────

function buildMeasureLayout(
  pm: PrelimMeasure,
  visibleParts: Part[],
  partBaselines: Record<string, number>,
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
    const noteBaselineY = partBaselines[part.id]

    for (const note of m.notes) {
      const info = pm.noteTickMap.get(note.id)
      if (!info) continue

      // Only voice-1 notes have slots; voice-2+ notes piggyback on the same slot
      const slot = slotByTick.get(info.tickOffset)
      if (!slot) continue
      const absSlotX = measureX + slot.x
      const absNoteX = absSlotX + slot.width / 2

      noteLayouts[note.id] = {
        noteId: note.id,
        tickOffset: info.tickOffset,
        x: absNoteX,
        y: noteBaselineY,
        topY: noteVisualTopY(noteBaselineY, note.octave ?? 0, displaySettings.fontSize),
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
  }
}

// ── computeLayout ────────────────────────────────────────────────────────────

export function computeLayout(
  score: Score,
  canvasWidth: number,
  measureText: MeasureTextFn = defaultMeasureText,
): LayoutPlan {
  const { displaySettings } = score
  const visibleParts = score.parts.filter((p) => p.visible)
  const partOrder = visibleParts.map((p) => p.id)
  const numMeasures = score.parts[0]?.measures.length ?? 0

  const headerH = estimateHeaderHeight(score)
  const labelColWidth = displaySettings.voiceLabelWidth + BAR_NUMBER_BOX_WIDTH
  const maxRowWidth = canvasWidth - displaySettings.margins.left - displaySettings.margins.right - labelColWidth

  const prelimMeasures = buildPrelimMeasures(visibleParts, numMeasures, displaySettings, measureText)
  const invalidMeasures = computeInvalidMeasures(score, visibleParts, prelimMeasures)
  const rowGroups = packMeasuresIntoRows(prelimMeasures, score.lineBreaks, score.measuresPerRow, maxRowWidth)

  const rows: RowLayout[] = []
  let rowY = headerH + displaySettings.margins.top

  for (let ri = 0; ri < rowGroups.length; ri++) {
    const group = rowGroups[ri]
    const contentX = displaySettings.margins.left + labelColWidth
    const groupMeasureIdxs = new Set(group.measures.map((pm) => pm.measureIndex))

    const annMetrics = computeAnnotationBandMetrics(score.annotations, groupMeasureIdxs, displaySettings.fontSize)
    const labelBandH = computeLabelBandH(score, group, displaySettings.fontSize)
    const heights = computePartHeightBudgets(group, visibleParts, partOrder, annMetrics, labelBandH, displaySettings)
    const positions = computeRowPositions(group, visibleParts, partOrder, heights, annMetrics, displaySettings, rowY)

    const { rowContentBottom, partBaselines } = positions
    const thisRowH = rowContentBottom - rowY + LYRIC_BOTTOM_PAD

    const measureLayouts: MeasureLayout[] = []
    let measureX = contentX
    for (const pm of group.measures) {
      measureLayouts.push(buildMeasureLayout(pm, visibleParts, partBaselines, measureX, displaySettings))
      measureX += pm.width
    }

    rows.push({
      rowIndex: ri,
      y: rowY,
      height: thisRowH,
      measures: measureLayouts,
      partTops: positions.partTops,
      partContentTops: positions.partContentTops,
      partBaselines: positions.partBaselines,
      partLyricTops: positions.partLyricTops,
      partAnnotationTops: positions.partAnnotationTops,
      systemAnnotationTop: positions.systemAnnotationTop,
      barlineTop: positions.barlineTop,
      barNumberBoxBottom: positions.barNumberBoxBottom,
      contentX,
      rowContentBottom,
    })

    rowY += thisRowH
  }

  const canvasHeight = rowY + displaySettings.margins.bottom

  return { rows, canvasWidth, canvasHeight, partOrder, headerHeight: headerH, invalidMeasures }
}

// ── assertTickAlignment ──────────────────────────────────────────────────────

export function assertTickAlignment(plan: LayoutPlan): void {
  for (const row of plan.rows) {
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

