import type { Score, Note, Duration } from "@/src/model"
import {
  DEFAULT_DIVISION,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
  BAR_NUMBER_BOX_HEIGHT_EXTRA,
  BAR_NUMBER_BOX_TOP_MARGIN,
  OVERLINE_COUNT,
  SCORE_FONT,
} from "@/src/model"

// ── Interfaces ─────────────────────────────────────────────────────────────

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
}

export interface RowLayout {
  rowIndex: number
  y: number              // absolute SVG y (top of row)
  height: number         // total height including all parts + lyric lines + spacing
  measures: MeasureLayout[]
  partTops: Record<string, number>      // partId → absolute SVG y (top of part's allocated space)
  partBaselines: Record<string, number> // partId → absolute SVG y of the numeral baseline
  partLyricTops: Record<string, number> // partId → absolute SVG y baseline of that part's verse 0 (verse v = + v*LYRIC_LINE_H). Absent for parts with no lyric lines.
  barlineTop: number     // absolute SVG y where barlines start (below bar-number-box padding, above first-part note content)
  contentX: number       // absolute SVG x where measures begin (after label + bar-number box)
  rowContentBottom: number  // absolute SVG y of the bottom of the last part's content (for barlines)
  // Amount added to maxAbove for parts with slurs in this row. 0 when no slurs are present.
}

export interface LayoutPlan {
  rows: RowLayout[]
  canvasWidth: number
  canvasHeight: number
  partOrder: string[]   // visible partIds in display order
  headerHeight: number  // height reserved for score header
}

// ── Numeral geometry helpers ─────────────────────────────────────────────────

// Approximate cap height of a numeral glyph above its baseline.
// Used by both the layout engine (to size rows) and the note/articulation renderers.
export function numeralCapH(fontSize: number): number { return fontSize * 0.75 }

// ── Duration helpers ────────────────────────────────────────────────────────

const DURATION_DENOMINATOR: Record<Duration, number> = {
  whole: 1, half: 2, quarter: 4, eighth: 8, sixteenth: 16, thirtysecond: 32,
}

function baseTicks(dur: Duration, division: number): number {
  return (4 * division) / DURATION_DENOMINATOR[dur]
}

export function computeNoteTicks(note: Note, division: number): number {
  const base = baseTicks(note.duration, division)
  if (note.tuplet !== null) {
    return Math.round((base * note.tuplet.ratio.normal) / note.tuplet.ratio.actual)
  }
  return base
}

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

function estimateHeaderHeight(score: Score): number {
  const fs = score.displaySettings.fontSize
  let h = fs * 2.2 + 12   // HEADER_INITIAL_Y_PAD + title text + gap
  if (score.subtitle) h += fs * 1.4 + 6
  if (score.lyricist || score.composer || score.arranger) h += fs * 0.9  // attr line + gaps
  h += fs * 1.2 + 8        // key/time/tempo line
  h += 10                  // gap before first row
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
export const LYRIC_LINE_H = 14            // px — height per lyric text line (verse spacing)
const LYRIC_FIRST_BASELINE_GAP = 12       // px — gap from a part's content bottom to verse-0 baseline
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

// ── computeLayout ────────────────────────────────────────────────────────────

export function computeLayout(
  score: Score,
  canvasWidth: number,
  measureText: MeasureTextFn = defaultMeasureText,
): LayoutPlan {
  const displaySettings = score.displaySettings
  const visibleParts = score.parts.filter((p) => p.visible)
  const partOrder = visibleParts.map((p) => p.id)
  const numMeasures = score.parts[0]?.measures.length ?? 0

  // Pre-compute lyric syllable widths
  const syllableWidthCache = new Map<string, number>()
  function getSyllableWidth(text: string): number {
    if (!syllableWidthCache.has(text)) {
      syllableWidthCache.set(text, measureText(text, displaySettings.fontSize * CANVAS_MEASURE_FONT_SCALE))
    }
    return syllableWidthCache.get(text)!
  }

  const headerH = estimateHeaderHeight(score)

  // voiceLabelWidth column + bar-number box at start of each row
  const labelColWidth = displaySettings.voiceLabelWidth + BAR_NUMBER_BOX_WIDTH
  const maxRowWidth = canvasWidth - displaySettings.margins.left - displaySettings.margins.right - labelColWidth

  // ── Phase 1: compute per-measure tick slots and widths ─────────────────

  interface PrelimMeasure {
    measureIndex: number
    width: number
    tickSlots: TickSlot[]
    division: number
    // noteId → { tickOffset, voice }  — for Phase 4
    noteTickMap: Map<string, { tickOffset: number; voice: number; partId: string }>
  }

  const prelimMeasures: PrelimMeasure[] = []

  for (let mi = 0; mi < numMeasures; mi++) {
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
      // Group by voice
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

    const measureW = relX + MEASURE_RIGHT_PAD  // total content width

    prelimMeasures.push({
      measureIndex: mi,
      width: measureW,
      tickSlots,
      division,
      noteTickMap,
    })
  }

  // ── Phase 2: pack measures into rows ────────────────────────────────────

  interface RowGroup {
    measures: PrelimMeasure[]
  }
  const rowGroups: RowGroup[] = []
  let currentGroup: PrelimMeasure[] = []
  let currentGroupWidth = 0

  const lineBreakSet = new Set(score.lineBreaks)

  for (let mi = 0; mi < numMeasures; mi++) {
    const pm = prelimMeasures[mi]

    // Forced line break
    if (lineBreakSet.has(mi) && currentGroup.length > 0) {
      rowGroups.push({ measures: currentGroup })
      currentGroup = []
      currentGroupWidth = 0
    }

    // (a) Hard cap: before appending
    if (currentGroup.length === score.measuresPerRow) {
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

  // ── Phase 3: compute row y positions and absolute measure x ─────────────

  const rows: RowLayout[] = []
  let rowY = headerH + displaySettings.margins.top

  for (let ri = 0; ri < rowGroups.length; ri++) {
    const group = rowGroups[ri]
    const contentX = displaySettings.margins.left + labelColWidth

    // Compute max above/below-baseline heights per part for this row.
    // The tallest note in a part (across all measures) drives that part's allocated space.
    const maxAbove: Record<string, number> = {}
    const maxBelow: Record<string, number> = {}
    let firstPartNaturalAbove = numeralCapH(displaySettings.fontSize) + NOTE_TOP_CLEARANCE
    for (const part of visibleParts) {
      let aboveH = numeralCapH(displaySettings.fontSize) + NOTE_TOP_CLEARANCE
      let belowH = (displaySettings.fontSize - numeralCapH(displaySettings.fontSize)) + NOTE_BOTTOM_CLEARANCE
      for (const pm of group.measures) {
        const m = part.measures[pm.measureIndex]
        if (!m) continue
        for (const note of m.notes) {
          aboveH = Math.max(aboveH, noteAboveBaselineH(note, displaySettings.fontSize))
          belowH = Math.max(belowH, noteBelowBaselineH(note, displaySettings.fontSize))
        }
      }
      // First part: reserve space so the bar number box sits above note visual content.
      // Save the natural value first so barlineTop can exclude the extra padding.
      if (part.id === partOrder[0]) {
        firstPartNaturalAbove = aboveH
        const barNumBoxBottom = displaySettings.fontSize + BAR_NUMBER_BOX_HEIGHT_EXTRA + BAR_NUMBER_BOX_TOP_MARGIN
        const minAboveForBox = barNumBoxBottom + numeralCapH(displaySettings.fontSize) + NOTE_TOP_CLEARANCE
        aboveH = Math.max(aboveH, minAboveForBox)
      }
      maxAbove[part.id] = aboveH
      maxBelow[part.id] = belowH
    }

    // Position each part: partTop → baseline → bottom of part content → per-part lyric band
    const partTops: Record<string, number> = {}
    const partBaselines: Record<string, number> = {}
    const partLyricTops: Record<string, number> = {}
    let partY = rowY
    for (const part of visibleParts) {
      partTops[part.id] = partY
      partBaselines[part.id] = partY + maxAbove[part.id]
      const contentBottom = partY + maxAbove[part.id] + maxBelow[part.id]
      // Reserve a lyric band directly under this part's notes (M4 per-part bands).
      const verseCount = part.lyricLines.length
      let lyricBandH = 0
      if (verseCount > 0) {
        partLyricTops[part.id] = contentBottom + LYRIC_FIRST_BASELINE_GAP
        lyricBandH = LYRIC_FIRST_BASELINE_GAP + (verseCount - 1) * LYRIC_LINE_H + LYRIC_BAND_BOTTOM_PAD
      }
      partY = contentBottom + lyricBandH + displaySettings.lineSpacing
    }
    const rowContentBottom = partY - displaySettings.lineSpacing  // drop the last inter-part gap

    // Barlines start where the first part's note content begins, excluding bar-number-box padding.
    const firstPartId = partOrder[0]
    const barlineTop = firstPartId !== undefined
      ? (partTops[firstPartId] ?? rowY) + ((maxAbove[firstPartId] ?? 0) - firstPartNaturalAbove)
      : rowY

    // Per-part lyric bands are already folded into rowContentBottom above.
    const thisRowH = rowContentBottom - rowY + LYRIC_BOTTOM_PAD

    // Build MeasureLayouts with absolute x and note positions
    const measureLayouts: MeasureLayout[] = []
    let measureX = contentX

    for (const pm of group.measures) {
      const noteLayouts: Record<string, NoteLayout> = {}

      // Build a map from tickOffset to slot
      const slotByTick = new Map<number, TickSlot>()
      for (const slot of pm.tickSlots) slotByTick.set(slot.tickOffset, slot)

      // For each visible part, for each note, compute NoteLayout
      for (const part of visibleParts) {
        const m = part.measures[pm.measureIndex]
        if (!m) continue
        // noteBaselineY = top of part + above-baseline budget for this part
        const noteBaselineY = partTops[part.id] + maxAbove[part.id]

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

      measureLayouts.push({
        measureIndex: pm.measureIndex,
        x: measureX,
        width: pm.width,
        tickSlots: pm.tickSlots,
        noteLayouts,
        division: pm.division,
      })
      measureX += pm.width
    }

    rows.push({
      rowIndex: ri,
      y: rowY,
      height: thisRowH,
      measures: measureLayouts,
      partTops,
      partBaselines,
      partLyricTops,
      barlineTop,
      contentX,
      rowContentBottom,
    })

    rowY += thisRowH
  }

  const canvasHeight = rowY + displaySettings.margins.bottom

  return {
    rows,
    canvasWidth,
    canvasHeight,
    partOrder,
    headerHeight: headerH,
  }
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

// Re-export SCORE_FONT for renderers that need it
export { SCORE_FONT }
