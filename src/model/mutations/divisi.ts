import type { Score, Note, Accidental, DivisiPitch } from "../types"
import { MAX_OCTAVE, MAX_DIVISI_LINES } from "../constants"
import { voiceLineCount } from "../accessors/access"
import type { CursorPosition } from "../../store/useEditorStore"
import { clamp } from "@/lib/utils"

// Split-pitch edits on Note.divisi. Line 1 is the note's own pitch (edited by the normal
// note mutations); lines 2–3 live in divisi[0..1]. Each function returns the same score
// object when the edit is rejected, so callers can detect a no-op by identity.

type Degree = DivisiPitch["degree"]

function mapNoteAtCursor(score: Score, cursor: CursorPosition, update: (note: Note) => Note): Score {
  const { partId, measureIndex, noteIndex } = cursor
  return {
    ...score,
    parts: score.parts.map((p) =>
      p.id !== partId ? p : {
        ...p,
        measures: p.measures.map((m, i) =>
          i !== measureIndex ? m : {
            ...m,
            notes: m.notes.map((n, ni) => (ni !== noteIndex ? n : update(n))),
          }
        ),
      }
    ),
  }
}

function noteAt(score: Score, cursor: CursorPosition): Note | undefined {
  return score.parts.find((p) => p.id === cursor.partId)?.measures[cursor.measureIndex]?.notes[cursor.noteIndex]
}

// Sets the degree of voice line 2 or 3. A missing line is created (host's octave, no
// accidental) only when it is the next free line; any other gap is rejected.
export function setDivisiPitch(score: Score, cursor: CursorPosition, line: number, degree: Degree): Score {
  const note = noteAt(score, cursor)
  if (!note || note.type !== "note" || line < 2 || line > MAX_DIVISI_LINES) return score
  const count = voiceLineCount(note)
  if (line > count + 1) return score
  return mapNoteAtCursor(score, cursor, (n) => {
    const divisi = [...(n.divisi ?? [])]
    divisi[line - 2] = line <= count
      ? { ...divisi[line - 2], degree }
      : { degree, octave: n.octave, accidental: null }
    return { ...n, divisi }
  })
}

// Octave shift or accidental toggle on an existing line 2 or 3.
export function updateDivisiPitch(
  score: Score,
  cursor: CursorPosition,
  line: number,
  patch: { octaveDelta?: 1 | -1; toggleAccidental?: Accidental },
): Score {
  const note = noteAt(score, cursor)
  if (!note || line < 2 || line > voiceLineCount(note)) return score
  return mapNoteAtCursor(score, cursor, (n) => {
    const divisi = (n.divisi ?? []).map((pitch, i): DivisiPitch => {
      if (i !== line - 2) return pitch
      const octave = patch.octaveDelta === undefined
        ? pitch.octave
        : clamp(pitch.octave + patch.octaveDelta, -MAX_OCTAVE, MAX_OCTAVE)
      const accidental = patch.toggleAccidental === undefined
        ? pitch.accidental
        : pitch.accidental === patch.toggleAccidental ? null : patch.toggleAccidental
      return { ...pitch, octave, accidental }
    })
    return { ...n, divisi }
  })
}

// Removes line 2 or 3; lower lines move up. The field is deleted when it empties.
export function removeDivisiLine(score: Score, cursor: CursorPosition, line: number): Score {
  const note = noteAt(score, cursor)
  if (!note || line < 2 || line > voiceLineCount(note)) return score
  return mapNoteAtCursor(score, cursor, (n) => {
    const divisi = (n.divisi ?? []).filter((_, i) => i !== line - 2)
    if (divisi.length > 0) return { ...n, divisi }
    const { divisi: _divisi, ...rest } = n
    return rest
  })
}
