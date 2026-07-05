import type { Duration, Note } from "../types"
import { DEFAULT_DIVISION } from "../constants"

// Single source of truth for duration ↔ tick arithmetic. Previously duplicated
// between the mutation engine (DEFAULT_DIVISION-based) and the layout engine
// (per-measure LCM division). Tick duration per note: 4 × division / denominator.

export const DURATION_DENOMINATOR: Record<Duration, number> = {
  whole: 1, half: 2, quarter: 4, eighth: 8, sixteenth: 16, thirtysecond: 32,
}

export function durationTicks(duration: Duration, division: number = DEFAULT_DIVISION): number {
  return (4 * division) / DURATION_DENOMINATOR[duration]
}

// Tuplet-aware effective tick length: nominal duration scaled by ratio.normal/ratio.actual.
// Unrounded — the mutation engine relies on exact values for its tick sums.
export function noteTicks(note: Note, division: number = DEFAULT_DIVISION): number {
  const base = durationTicks(note.duration, division)
  if (!note.tuplet) return base
  return (base * note.tuplet.ratio.normal) / note.tuplet.ratio.actual
}

// Rounded variant used by the layout engine, whose per-measure division is LCM-adjusted
// so results are integral up to float error; Math.round guards against that error.
export function computeNoteTicks(note: Note, division: number): number {
  return Math.round(noteTicks(note, division))
}
