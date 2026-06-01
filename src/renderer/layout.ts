import type { Score, Note, Duration } from "@/src/model"
import {
  DEFAULT_DIVISION,
  BASE_NOTE_WIDTH,
  MEASURE_LEFT_PAD,
  MEASURE_RIGHT_PAD,
  BAR_NUMBER_BOX_WIDTH,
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
  partTops: Record<string, number>   // partId → absolute SVG y (top of part's note row)
  contentX: number       // absolute SVG x where measures begin (after label + bar-number box)
}

export interface LayoutPlan {
  rows: RowLayout[]
  canvasWidth: number
  canvasHeight: number
  partOrder: string[]   // visible partIds in display order
  headerHeight: number  // height reserved for score header
}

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

function defaultMeasureText(text: string, fontSize: number): number {
  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.font = `${Math.round(fontSize * 0.85)}px sans-serif`
        return ctx.measureText(text).width
      }
    } catch {
      // fall through to estimate
    }
  }
  return text.length * fontSize * 0.55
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
  let h = fs * 2.2 + 12   // title
  if (score.subtitle) h += fs * 1.4 + 6
  h += fs * 1.2 + 8        // key/time/tempo line
  h += 10                  // gap before first row
  return Math.ceil(h)
}

// ── Row height ───────────────────────────────────────────────────────────────

function rowHeight(score: Score, lyricLineCount: number): number {
  const ds = score.displaySettings
  const nParts = score.parts.filter((p) => p.visible).length
  let h = nParts * ds.voiceRowHeight
  if (nParts > 1) h += (nParts - 1) * ds.lineSpacing
  h += lyricLineCount * 14  // 14px per lyric line
  h += 8                    // bottom padding per row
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
      syllableWidthCache.set(text, measureText(text, displaySettings.fontSize * 0.85))
    }
    return syllableWidthCache.get(text)!
  }

  // Count max lyric lines across visible parts
  const maxLyricLines = Math.max(
    0,
    ...visibleParts.map((p) => p.lyricLines.length),
  )

  const rowH = rowHeight(score, maxLyricLines)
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
      const slotW = Math.max(minW, lyricW, 4)  // never narrower than 4px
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

    // Absolute x of content area for this row
    const contentX = displaySettings.margins.left + labelColWidth

    // Compute partTops within this row
    const partTops: Record<string, number> = {}
    let partY = rowY
    for (const part of visibleParts) {
      partTops[part.id] = partY
      partY += displaySettings.voiceRowHeight + displaySettings.lineSpacing
    }

    // Build MeasureLayouts with absolute x and note positions
    const measureLayouts: MeasureLayout[] = []
    let measureX = contentX

    for (const pm of group.measures) {
      const noteLayouts: Record<string, NoteLayout> = {}

      // Build a map from tickOffset to slot
      const slotByTick = new Map<number, TickSlot>()
      for (const slot of pm.tickSlots) {
        slotByTick.set(slot.tickOffset, slot)
      }

      // For each visible part, for each note, compute NoteLayout
      for (const part of visibleParts) {
        const m = part.measures[pm.measureIndex]
        if (!m) continue
        const partTop = partTops[part.id]
        const noteBaselineY = partTop + displaySettings.voiceRowHeight * 0.65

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
      height: rowH,
      measures: measureLayouts,
      partTops,
      contentX,
    })

    rowY += rowH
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
