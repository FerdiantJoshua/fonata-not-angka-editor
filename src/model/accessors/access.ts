import type { Score, Part, Measure, Note, Annotation } from "../types"
import type { CursorPosition } from "../../store/useEditorStore"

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

export type TimeSignature = Score["timeSignature"]

// The time signature in effect at every measure index (one entry per measure of
// score.parts[0], the score-wide SSOT copy of Measure.timeSignatureChange marks — see
// Part.measures' doc comment). Single forward walk: a change applies from its own measure
// onward until superseded. Shared by computeInvalidMeasures, addPart, and the layout
// engine's beat-boundary math (M1 known limitation #9).
export function effectiveTimeSignatures(score: Score): TimeSignature[] {
  const source = score.parts[0]
  if (!source) return []
  let timeSignature = score.timeSignature
  return source.measures.map((m) => {
    if (m.timeSignatureChange) timeSignature = m.timeSignatureChange
    return timeSignature
  })
}
