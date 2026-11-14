import type { Score, Duration } from "../types"
import { makeRest, greedyFill } from "../accessors/note-factory"
import { durationTicks } from "../accessors/ticks"
import { partById } from "../accessors/access"
import { detachNotes } from "./clipboard-ops"
import type { MutationResult } from "./entry"
import type { CursorPosition } from "../../store/useEditorStore"

// Emergency exits for a bar with the wrong beat count. They change the bar's length, in the
// cursor's part only.

// Removes the note (no rest left) and detaches its attachments. A bar's last note is kept.
export function forceDeleteNoteAtCursor(score: Score, cursor: CursorPosition): MutationResult {
  const part = partById(score, cursor.partId)
  const measure = part?.measures[cursor.measureIndex]
  const note = measure?.notes[cursor.noteIndex]
  if (!part || !measure || !note || measure.notes.length <= 1) return { score, newCursor: cursor }

  const parts = score.parts.map((p) =>
    p.id !== part.id
      ? p
      : {
          ...p,
          measures: p.measures.map((m, i) =>
            i === cursor.measureIndex ? { ...m, notes: m.notes.filter((n) => n.id !== note.id) } : m,
          ),
        },
  )
  const noteIndex = Math.min(cursor.noteIndex, measure.notes.length - 2)
  return { score: detachNotes({ ...score, parts }, [note.id]), newCursor: { ...cursor, noteIndex } }
}

// Inserts rest(s) of `duration` before the cursor. Whole/half become quarter rests.
export function forceInsertRestAtCursor(score: Score, cursor: CursorPosition, duration: Duration): MutationResult {
  const part = partById(score, cursor.partId)
  const measure = part?.measures[cursor.measureIndex]
  const anchor = measure?.notes[cursor.noteIndex]
  if (!part || !measure || !anchor) return { score, newCursor: cursor }

  const rests = greedyFill(durationTicks(duration), (restDuration) => makeRest(restDuration, anchor.voice))
  const parts = score.parts.map((p) =>
    p.id !== part.id
      ? p
      : {
          ...p,
          measures: p.measures.map((m, i) =>
            i === cursor.measureIndex
              ? { ...m, notes: [...m.notes.slice(0, cursor.noteIndex), ...rests, ...m.notes.slice(cursor.noteIndex)] }
              : m,
          ),
        },
  )
  return { score: { ...score, parts }, newCursor: cursor }
}
