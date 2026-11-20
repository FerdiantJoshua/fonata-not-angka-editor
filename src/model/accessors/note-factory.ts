import type { Duration, Note } from "../types"
import { makeId } from "./id"
import { durationTicks } from "./ticks"
import { MAX_OCTAVE } from "../constants"

// Shared Note construction. Rest and dot literals were previously written out
// inline (~6 sites across mutations.ts and factory.ts); a "dot" is an independent
// sustain-continuation Note per the model invariant (no Note.dotted boolean exists).

export function makeRest(duration: Duration, voice: number = 1): Note {
  return {
    id: makeId(),
    type: "rest",
    degree: null,
    octave: 0,
    accidental: null,
    duration,
    voice,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

export function makeDot(duration: Duration, voice: number = 1): Note {
  return {
    id: makeId(),
    type: "dot",
    degree: null,
    octave: 0,
    accidental: null,
    duration,
    voice,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

// Drops Note.divisi. Apply wherever a note becomes (or is replaced by) a rest or dot:
// the schema allows split pitches on type "note" only.
export function withoutDivisi(note: Note): Note {
  if (note.divisi === undefined) return note
  const { divisi: _divisi, ...rest } = note
  return rest
}

// Clones notes with fresh IDs, returning an origId → newId map so callers can
// rewrite slur/annotation/lyric references consistently. The only remap
// implementation in the app — shared by clipboard paste and duplicateMeasure.
export function remapNoteIds(notes: Note[]): { notes: Note[]; idMap: Record<string, string> } {
  const idMap: Record<string, string> = {}
  const remapped = notes.map((n) => {
    const newId = makeId()
    idMap[n.id] = newId
    return { ...n, id: newId }
  })
  return { notes: remapped, idMap }
}

// Greedy decomposition ladder: largest non-tuplet-legal duration first.
// "whole"/"half" are invalid outside tuplets per the model invariant, and any
// remainder ≥ a quarter decomposes into quarters here identically to the removed
// whole/half special-casing.
export const FILL_DURATIONS: Duration[] = ["quarter", "eighth", "sixteenth", "thirtysecond"]

// Fills exactly `ticks` ticks with notes produced by `make(duration, index)`,
// where `index` is the position within the produced sequence (0 = first note).
// Shared engine behind rest fills, dot fills, and pitch-plus-dot expansion.
export function greedyFill(ticks: number, make: (duration: Duration, index: number) => Note): Note[] {
  const notes: Note[] = []
  let remaining = ticks
  for (const duration of FILL_DURATIONS) {
    const t = durationTicks(duration)
    while (remaining >= t) {
      notes.push(make(duration, notes.length))
      remaining -= t
    }
  }
  return notes
}

// One octave step. A pitch inside ±MAX_OCTAVE is clamped to it, as before.
// A pitch already outside (imported files can have them) moves by the full step,
// so Ctrl+↓ never pulls a 6-dot note up or down to 4.
export function shiftOctaveValue(octave: number, delta: number): number {
  const shifted = octave + delta
  if (Math.abs(octave) > MAX_OCTAVE) return shifted
  return Math.max(-MAX_OCTAVE, Math.min(MAX_OCTAVE, shifted))
}

// Ticks a run starting at `offsetTicks` can fill before it would cross a beat (or the bar's end).
// - Pickup beats count from the bar's end: pass the bar's beat offset as `pickupOffsetTicks`.
// - `barLengthTicks` stops a short closing bar from letting a note spill over.
export function ticksBeforeBoundary(
  offsetTicks: number,
  beatTicks: number,
  pickupOffsetTicks: number,
  barLengthTicks: number,
): number {
  const ticksWithinBeat = (offsetTicks + pickupOffsetTicks) % beatTicks
  const remainingInBeat = ticksWithinBeat === 0 ? beatTicks : beatTicks - ticksWithinBeat
  const remainingInBar = barLengthTicks - offsetTicks
  return remainingInBar > 0 ? Math.min(remainingInBeat, remainingInBar) : remainingInBeat
}

// One run of `totalTicks` that crosses a beat, split so it never does:
//   • the part up to the boundary = a head + continuation notes,
//   • the overflow = continuation notes only.
// Shared by typing a note (entry.ts) and MusicXML import, so both place notes the same way.
// `makeHead` builds the first note (a pitch, a rest or a leading dot); `makeContinuation` the rest.
export function splitRunAtBeats(
  totalTicks: number,
  ticksBeforeBoundaryValue: number,
  makeHead: (duration: Duration) => Note,
  makeContinuation: (duration: Duration) => Note,
): Note[] {
  const first = Math.min(totalTicks, ticksBeforeBoundaryValue)
  return [
    ...greedyFill(first, (duration, index) => (index === 0 ? makeHead(duration) : makeContinuation(duration))),
    ...greedyFill(totalTicks - first, makeContinuation),
  ]
}
