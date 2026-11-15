import type { Duration, Note } from "../types"
import { makeId } from "./id"
import { durationTicks } from "./ticks"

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
