import type { Score, Part, Measure, Note } from "../types"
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
