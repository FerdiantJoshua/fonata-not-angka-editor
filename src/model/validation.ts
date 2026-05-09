import type { Note } from "./types"

// Throws if the note violates the tuplet-only carve-out for "whole"/"half" durations.
export function assertNonTupletDurationValid(note: Note): void {
  if ((note.duration === "whole" || note.duration === "half") && note.tuplet === null) {
    throw new Error(
      `Note ${note.id}: duration "${note.duration}" is only valid on tuplet members (Note.tuplet !== null). ` +
      `Non-tuplet whole/half musical durations must be stored as quarter-plus-dots runs.`
    )
  }
}

// Returns true if the note passes the invariant.
export function isNonTupletDurationValid(note: Note): boolean {
  if ((note.duration === "whole" || note.duration === "half") && note.tuplet === null) {
    return false
  }
  return true
}

// Validates all notes in an array; returns a list of error strings (empty = all valid).
export function validateNotes(notes: Note[]): string[] {
  const errors: string[] = []
  for (const note of notes) {
    if (!isNonTupletDurationValid(note)) {
      errors.push(
        `Note ${note.id} (type=${note.type}): duration "${note.duration}" requires tuplet !== null`
      )
    }
  }
  return errors
}
