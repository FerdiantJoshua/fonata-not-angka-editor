import type { Score, ChordSymbol } from "../types"
import { makeId } from "../accessors/id"
import { chordAt, compareChordPositions, expectedMeasureChordTicks, type ChordPosition } from "../accessors/chords"

// ── Chord mutations ──────────────────────────────────────────────────────────
// Score.chords is one score-wide list. A chord is addressed by (measureIndex, tickOffset),
// tickOffset in the chord tick unit. Every function returns the SAME score object when
// nothing changes, so a no-op adds no undo entry.

function sortChords(chords: ChordSymbol[]): ChordSymbol[] {
  return [...chords].sort(compareChordPositions)
}

// Create, replace or remove the chord at one position.
//   - empty text  -> removes the chord there (no-op when there is none)
//   - same text   -> same score
//   - other text  -> replaces in place (keeps the id), or creates
// The text is stored as typed. Flat / sharp signs are a drawing concern (formatChordText).
export function setChord(score: Score, measureIndex: number, tickOffset: number, text: string): { score: Score } {
  const existing = chordAt(score, measureIndex, tickOffset)
  if (text.trim() === "") {
    if (!existing) return { score }
    return { score: { ...score, chords: score.chords.filter((chord) => chord.id !== existing.id) } }
  }
  if (existing) {
    if (existing.text === text) return { score }
    return { score: { ...score, chords: score.chords.map((chord) => (chord.id === existing.id ? { ...chord, text } : chord)) } }
  }
  const created: ChordSymbol = { id: makeId(), measureIndex, tickOffset, text }
  return { score: { ...score, chords: sortChords([...score.chords, created]) } }
}

// Removes every chord from `from` to `to`, both ends included. The two may come in either order.
export function clearChordsInRange(score: Score, from: ChordPosition, to: ChordPosition): { score: Score } {
  const [start, end] = compareChordPositions(from, to) <= 0 ? [from, to] : [to, from]
  const chords = score.chords.filter(
    (chord) => compareChordPositions(chord, start) < 0 || compareChordPositions(chord, end) > 0,
  )
  return chords.length === score.chords.length ? { score } : { score: { ...score, chords } }
}

// ── Chords follow measure edits ──────────────────────────────────────────────
// Called by measure-ops.ts, the same way it shifts annotations and voltas.

// A measure was inserted at insertAt: chords at or after it move one measure later.
export function shiftChordsForMeasureInsert(chords: ChordSymbol[], insertAt: number): ChordSymbol[] {
  return chords.map((chord) => (chord.measureIndex >= insertAt ? { ...chord, measureIndex: chord.measureIndex + 1 } : chord))
}

// A measure was deleted: its chords go, later chords move one measure back.
export function shiftChordsForMeasureDelete(chords: ChordSymbol[], deletedIndex: number): ChordSymbol[] {
  return chords
    .filter((chord) => chord.measureIndex !== deletedIndex)
    .map((chord) => (chord.measureIndex > deletedIndex ? { ...chord, measureIndex: chord.measureIndex - 1 } : chord))
}

// Copies of sourceIndex's chords, placed on targetIndex, each with a new id.
export function copyChordsOfMeasure(chords: ChordSymbol[], sourceIndex: number, targetIndex: number): ChordSymbol[] {
  return chords
    .filter((chord) => chord.measureIndex === sourceIndex)
    .map((chord) => ({ ...chord, id: makeId(), measureIndex: targetIndex }))
}

// After a meter or partial-bar edit: in every measure whose expected length changed, drop the
// chords at or past the new length. Measures whose length did not change keep all their chords.
// Returns `next` itself when no chord is dropped.
export function dropChordsPastChangedLengths(previous: Score, next: Score): Score {
  if (next.chords.length === 0) return next
  const newLengthByMeasure = new Map<number, number>()
  const chords = next.chords.filter((chord) => {
    let newLength = newLengthByMeasure.get(chord.measureIndex)
    if (newLength === undefined) {
      const after = expectedMeasureChordTicks(next, chord.measureIndex)
      const before = expectedMeasureChordTicks(previous, chord.measureIndex)
      newLength = after === before ? Number.POSITIVE_INFINITY : after
      newLengthByMeasure.set(chord.measureIndex, newLength)
    }
    return chord.tickOffset < newLength
  })
  return chords.length === next.chords.length ? next : { ...next, chords }
}
