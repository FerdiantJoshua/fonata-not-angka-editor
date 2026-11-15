import type { Score, Part, Measure, Note, Annotation, TonicMode, Accidental } from "../types"
import type { CursorPosition } from "../../store/useEditorStore"
import { DEFAULT_DIVISION } from "../constants"

// Read-only lookup helpers. The inline chain
// `score.parts.find((p) => p.id === pos.partId)?.measures[mi]?.notes[ni]`
// used to be repeated across the keyboard handler, App.tsx, and mutations.

export function partById(score: Score, partId: string): Part | undefined {
  return score.parts.find((p) => p.id === partId)
}

export function measureAtCursor(score: Score, pos: CursorPosition): Measure | undefined {
  return partById(score, pos.partId)?.measures[pos.measureIndex]
}

export function noteAtCursor(score: Score, pos: CursorPosition): Note | undefined {
  return measureAtCursor(score, pos)?.notes[pos.noteIndex]
}

// Number of voice lines a note shows: 1 (own pitch) + split pitches. Rests/dots are always 1.
export function voiceLineCount(note: Note): number {
  return 1 + (note.type === "note" ? (note.divisi?.length ?? 0) : 0)
}

// Pitch of voice line 1–3 (line 1 = the note's own pitch), or null if the line doesn't exist.
export function voiceLinePitch(
  note: Note,
  line: number,
): { degree: 1 | 2 | 3 | 4 | 5 | 6 | 7; octave: number; accidental: Accidental | null } | null {
  if (note.type !== "note" || note.degree === null) return null
  if (line === 1) return { degree: note.degree, octave: note.octave, accidental: note.accidental }
  return note.divisi?.[line - 2] ?? null
}

// All annotations co-located at a slot, in stack order (index 0 = closest to the notes,
// matching annotation-renderer's stackIndexMap). Used by Alt+↑/↓ stack cycling.
export function annotationsAtSlot(
  score: Score,
  partId: string | null,
  measureIndex: number,
  noteId: string | null,
): Annotation[] {
  return score.annotations.filter(
    (a) => a.partId === partId && a.measureIndex === measureIndex && a.noteId === noteId,
  )
}

// The tonic mode in effect at a measure: walks MeasureProperty.keyChange marks from
// measure 0 up to and including measureIndex, falling back to Score.tonicMode when no
// key change has occurred yet. Seeds the key-change dialog and the key-change label's
// own tonic mode (localized per change, not Score-wide — see setMeasureKeyChange).
export function effectiveTonicMode(score: Score, measureIndex: number): TonicMode {
  let tonicMode = score.tonicMode
  for (let i = 0; i <= measureIndex && i < score.measureProperties.length; i++) {
    const change = score.measureProperties[i].keyChange
    if (change) tonicMode = change.tonicMode
  }
  return tonicMode
}

export type TimeSignature = Score["timeSignature"]

// The time signature in effect at every measure index (one entry per measure of
// score.measureProperties). Single forward walk: a change applies from its own measure
// onward until superseded. Shared by computeInvalidMeasures, addPart, and the layout
// engine's beat-boundary math (M1 known limitation #9).
export function effectiveTimeSignatures(score: Score): TimeSignature[] {
  let timeSignature = score.timeSignature
  return score.measureProperties.map((mp) => {
    // Built explicitly: the change's label style must never leak into the effective meter.
    if (mp.timeSignatureChange) {
      timeSignature = { numerator: mp.timeSignatureChange.numerator, denominator: mp.timeSignatureChange.denominator }
    }
    return timeSignature
  })
}

// Label style defaults (v3.6): key = italic; meter = italic + bold.
const KEY_CHANGE_DEFAULT_STYLE = { italic: true, bold: false }
const METER_CHANGE_DEFAULT_STYLE = { italic: true, bold: true }

export function resolveChangeLabelStyle<T extends { italic?: boolean; bold?: boolean }>(
  kind: "key" | "meter",
  change: T | null | undefined,
): { italic: boolean; bold: boolean } {
  const defaults = kind === "key" ? KEY_CHANGE_DEFAULT_STYLE : METER_CHANGE_DEFAULT_STYLE
  return { italic: change?.italic ?? defaults.italic, bold: change?.bold ?? defaults.bold }
}

// score.measureProperties.length is the authoritative measure count for the score.
export function measureCount(score: Score): number {
  return score.measureProperties.length
}

// A bar's expected length: its partialLength, else the effective time signature.
export function expectedMeasureLength(score: Score, measureIndex: number): TimeSignature {
  return score.measureProperties[measureIndex]?.partialLength ?? effectiveTimeSignatures(score)[measureIndex]
}

// Pickup = bar 0 has a partialLength.
export function hasPickup(score: Score): boolean {
  return score.measureProperties[0]?.partialLength != null
}

// Bar number shown to the user: 0-based with a pickup, else 1-based.
export function displayBarNumber(score: Score, measureIndex: number): number {
  return hasPickup(score) ? measureIndex : measureIndex + 1
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}

// Beat count → stored fraction: 2 beats in 4/4 → {1,2}, 1.5 → {3,8}.
export function pickupBeatsToLength(beats: number, timeSignature: TimeSignature): TimeSignature {
  const numerator = Math.round(2 * beats)
  const denominator = 2 * timeSignature.denominator
  const divisor = greatestCommonDivisor(numerator, denominator)
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}

// Inverse of pickupBeatsToLength.
export function lengthToPickupBeats(length: TimeSignature, timeSignature: TimeSignature): number {
  return (length.numerator * timeSignature.denominator) / length.denominator
}

// Picker beat counts: half-beat steps below a full bar (0.5–3.5 in 4/4). /32 meters get whole
// beats only (half-beats would need a /64 denominator).
export function pickupBeatOptions(timeSignature: TimeSignature): number[] {
  const step = timeSignature.denominator === 32 ? 1 : 0.5
  const options: number[] = []
  for (let beats = step; beats < timeSignature.numerator; beats += step) options.push(beats)
  return options
}

// Pickup beats count from the bar's end, so bar 0 starts (full − pickup) ticks into a beat.
// 0 for every other bar.
export function pickupBeatOffsetTicks(score: Score, measureIndex: number, division: number = DEFAULT_DIVISION): number {
  if (measureIndex !== 0 || !hasPickup(score)) return 0
  const full = effectiveTimeSignatures(score)[0]
  const partial = expectedMeasureLength(score, 0)
  return Math.round((full.numerator / full.denominator - partial.numerator / partial.denominator) * 4 * division)
}
