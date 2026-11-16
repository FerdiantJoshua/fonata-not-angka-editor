import type { Duration, Note } from "../types"
import { DEFAULT_DIVISION, MIN_TUPLET_ACTUAL, MAX_TUPLET_ACTUAL } from "../constants"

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

// The only gcd / lcm in the codebase. Layout's computeDivision and the chord tick unit both use them.
export function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}
export function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b
}

// A measure's layout division: DEFAULT_DIVISION, widened so every tuplet in `notes` lands on a whole tick.
export function computeDivision(notes: Note[]): number {
  let division = DEFAULT_DIVISION
  for (const note of notes) {
    if (note.tuplet !== null) division = lcm(division, note.tuplet.ratio.actual)
  }
  return division
}

// Chord tick unit: ticks per quarter note for ChordSymbol.tickOffset.
// = lcm(DEFAULT_DIVISION, every allowed tuplet size). 27720 today (2^3 * 3^2 * 5 * 7 * 11).
// Derived, never typed as a literal: change DEFAULT_DIVISION or the tuplet bounds and it follows.
// Every measure's layout division divides it, so chord tick <-> layout tick converts exactly.
function deriveChordTicksPerQuarter(): number {
  let unit = DEFAULT_DIVISION
  for (let actual = MIN_TUPLET_ACTUAL; actual <= MAX_TUPLET_ACTUAL; actual++) unit = lcm(unit, actual)
  return unit
}
export const CHORD_TICKS_PER_QUARTER = deriveChordTicksPerQuarter()
