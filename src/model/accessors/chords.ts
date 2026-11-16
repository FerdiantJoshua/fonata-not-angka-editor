import type { Score, Note, ChordSymbol } from "../types"
import { CHORD_TICKS_PER_QUARTER, computeDivision, computeNoteTicks } from "./ticks"
import { expectedMeasureLength } from "./access"

// Read-only chord helpers. Every tick here is in the chord tick unit (CHORD_TICKS_PER_QUARTER
// per quarter note), never in a measure's layout division.
//
// One source of truth for "which chord slots exist in measure N". Three readers:
//   1. layout (Pass 1) merges the slots into the measure's tick slots,
//   2. Chord Mode navigation steps over them,
//   3. the chord clipboard walks them.

export interface ChordPosition {
  measureIndex: number
  tickOffset: number
}

// Measure, then tick. Negative = a is earlier.
export function compareChordPositions(a: ChordPosition, b: ChordPosition): number {
  return a.measureIndex - b.measureIndex || a.tickOffset - b.tickOffset
}

export function chordAt(score: Score, measureIndex: number, tickOffset: number): ChordSymbol | undefined {
  return score.chords.find((chord) => chord.measureIndex === measureIndex && chord.tickOffset === tickOffset)
}

// Chord ticks per layout tick for a measure whose layout division is `division`.
// Always a whole number: every layout division divides CHORD_TICKS_PER_QUARTER.
export function chordTicksPerLayoutTick(division: number): number {
  return CHORD_TICKS_PER_QUARTER / division
}

// The layout division of one measure: same input computeLayout uses (every note of every visible part).
function measureLayoutDivision(score: Score, measureIndex: number): number {
  const notes: Note[] = []
  for (const part of score.parts) {
    if (part.visible) notes.push(...(part.measures[measureIndex]?.notes ?? []))
  }
  return computeDivision(notes)
}

// Start tick of every note of one voice, plus the voice's end tick. Ticks are summed in the
// measure's layout division (rounded per note, exactly as layout does) and then scaled, so a
// slot tick always lands on a layout tick slot.
function voiceStartTicks(notes: Note[], voice: number, division: number): { starts: { noteIndex: number; tick: number }[]; end: number } {
  const scale = chordTicksPerLayoutTick(division)
  const starts: { noteIndex: number; tick: number }[] = []
  let layoutTick = 0
  notes.forEach((note, noteIndex) => {
    if (note.voice !== voice) return
    starts.push({ noteIndex, tick: layoutTick * scale })
    layoutTick += computeNoteTicks(note, division)
  })
  return { starts, end: layoutTick * scale }
}

// Where the measure's content ends: the longest visible part's voice-1 total.
// A chord at or past this tick is not a slot (not drawn, not reachable).
export function measureContentEndChordTick(score: Score, measureIndex: number): number {
  const division = measureLayoutDivision(score, measureIndex)
  let end = 0
  for (const part of score.parts) {
    if (!part.visible) continue
    end = Math.max(end, voiceStartTicks(part.measures[measureIndex]?.notes ?? [], 1, division).end)
  }
  return end
}

// A measure's expected length (meter or partialLength) in chord ticks.
export function expectedMeasureChordTicks(score: Score, measureIndex: number): number {
  const length = expectedMeasureLength(score, measureIndex)
  return (length.numerator * 4 * CHORD_TICKS_PER_QUARTER) / length.denominator
}

// The chord slots of one measure, sorted, no duplicates:
//   - every tick where a visible part starts a voice-1 note, dot or rest
//     (voice 1 only: those are the ticks layout gives a slot to),
//   - plus every tick that holds a chord, when it is before the content end.
// A collapsed measure has no slots. A part hidden by hideWhenEmpty still counts (hiding is vertical only).
export function chordSlotTicks(score: Score, measureIndex: number): number[] {
  if (score.measureProperties[measureIndex]?.collapsed) return []
  const division = measureLayoutDivision(score, measureIndex)
  const ticks = new Set<number>()
  let contentEnd = 0
  for (const part of score.parts) {
    if (!part.visible) continue
    const { starts, end } = voiceStartTicks(part.measures[measureIndex]?.notes ?? [], 1, division)
    for (const start of starts) ticks.add(start.tick)
    contentEnd = Math.max(contentEnd, end)
  }
  for (const chord of score.chords) {
    if (chord.measureIndex === measureIndex && chord.tickOffset < contentEnd) ticks.add(chord.tickOffset)
  }
  return Array.from(ticks).sort((a, b) => a - b)
}

// Start tick of the note at noteIndex, counted in that note's own voice. null if there is no such note.
export function noteStartChordTick(score: Score, partId: string, measureIndex: number, noteIndex: number): number | null {
  const notes = score.parts.find((part) => part.id === partId)?.measures[measureIndex]?.notes
  const note = notes?.[noteIndex]
  if (!notes || !note) return null
  const { starts } = voiceStartTicks(notes, note.voice, measureLayoutDivision(score, measureIndex))
  return starts.find((start) => start.noteIndex === noteIndex)?.tick ?? null
}

// Index (into Measure.notes) of the part's voice-1 entry sounding at `tick`: the last one that
// starts at or before it. Past the part's end, that is its last entry. null if the measure is empty.
export function soundingNoteAt(score: Score, partId: string, measureIndex: number, tick: number): number | null {
  const notes = score.parts.find((part) => part.id === partId)?.measures[measureIndex]?.notes
  if (!notes) return null
  const { starts } = voiceStartTicks(notes, 1, measureLayoutDivision(score, measureIndex))
  let sounding: number | null = starts[0]?.noteIndex ?? null
  for (const start of starts) {
    if (start.tick > tick) break
    sounding = start.noteIndex
  }
  return sounding
}

// Every chord slot from `from` to `to`, both ends included, in score order. The two may come in either order.
export function chordSlotsInRange(score: Score, from: ChordPosition, to: ChordPosition): ChordPosition[] {
  const [start, end] = compareChordPositions(from, to) <= 0 ? [from, to] : [to, from]
  const slots: ChordPosition[] = []
  for (let measureIndex = start.measureIndex; measureIndex <= end.measureIndex; measureIndex++) {
    for (const tickOffset of chordSlotTicks(score, measureIndex)) {
      const slot = { measureIndex, tickOffset }
      if (compareChordPositions(slot, start) >= 0 && compareChordPositions(slot, end) <= 0) slots.push(slot)
    }
  }
  return slots
}
