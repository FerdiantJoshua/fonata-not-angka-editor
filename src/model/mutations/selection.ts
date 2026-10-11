import type { Score, Note, Slur, PartShownLookup } from "../types"
import { makeId } from "../accessors/id"
import { partById } from "../accessors/access"
import { resolveNoteSequence, stepInSequence } from "./navigation"
import type { EditorState } from "../../store/useEditorStore"

// ── extendSelection ────────────────────────────────────────────────────────────
// Moves the cursor one step left or right within the anchor's part+voice, extending
// or contracting the selection range. Sets selectionAnchor on the first call.

export function extendSelection(
  score: Score,
  editorState: EditorState,
  direction: "left" | "right",
  isPartShownAt?: PartShownLookup,
): Partial<EditorState> {
  const { cursorPosition, selectionAnchor } = editorState
  if (!cursorPosition) return {}

  const anchor = selectionAnchor ?? cursorPosition

  const anchorPart = partById(score, anchor.partId)
  if (!anchorPart) return {}
  const anchorNote = anchorPart.measures[anchor.measureIndex]?.notes[anchor.noteIndex]
  if (!anchorNote) return {}
  const anchorVoice = anchorNote.voice

  const seq = resolveNoteSequence(score, anchor.partId, anchorVoice)
  const anchorIdx = seq.indexOf(anchorNote.id)
  if (anchorIdx < 0) return {}

  // Cursor must be in the same part as anchor
  if (cursorPosition.partId !== anchor.partId) return {}
  const cursorNote = anchorPart.measures[cursorPosition.measureIndex]?.notes[cursorPosition.noteIndex]
  if (!cursorNote) return {}

  const step = stepInSequence(score, anchor.partId, seq, cursorNote.id, direction === "right" ? "next" : "prev", isPartShownAt)
  if (!step) return {}

  const fromIdx = Math.min(anchorIdx, step.newIdx)
  const toIdx = Math.max(anchorIdx, step.newIdx)
  const selection = seq.slice(fromIdx, toIdx + 1)

  return { selectionAnchor: anchor, cursorPosition: step.pos, selection }
}

// ── collapseSelection ─────────────────────────────────────────────────────────
// Clears the selection anchor and selection array. Returns {} if already collapsed.

export function collapseSelection(editorState: EditorState): Partial<EditorState> {
  if (editorState.selectionAnchor === null && editorState.selection === null) return {}
  return { selectionAnchor: null, selection: null }
}

// ── toggleSlurOnSelection ─────────────────────────────────────────────────────
// Applies or removes a slur over the selection. Trims endpoints to type:"note",
// then applies the toggle-off rule (remove if all notes already covered by a slur
// on this part) or creates a new Slur.

export function toggleSlurOnSelection(
  score: Score,
  selection: string[],
  partId: string,
): { score: Score } {
  // Build flat note map for quick lookup
  const noteMap = new Map<string, Note>()
  for (const part of score.parts) {
    for (const measure of part.measures) {
      for (const note of measure.notes) {
        noteMap.set(note.id, note)
      }
    }
  }

  // Trim to type:"note" entries only
  const noteEntries = selection
    .map((id) => noteMap.get(id))
    .filter((n): n is Note => n !== undefined && n.type === "note")

  if (noteEntries.length < 2) return { score }

  const startNoteId = noteEntries[0].id
  const endNoteId = noteEntries[noteEntries.length - 1].id

  // Toggle-off rule: remove only an exact-match slur (same start + end).
  // A selection that is a subset of a larger slur creates a new slur, not a removal.
  const coveringSlur = score.slurs.find((slur) =>
    slur.partId === partId &&
    slur.startNoteId === startNoteId &&
    slur.endNoteId === endNoteId
  )

  if (coveringSlur) {
    return { score: { ...score, slurs: score.slurs.filter((s) => s.id !== coveringSlur.id) } }
  }

  const newSlur: Slur = {
    id: makeId(),
    partId,
    startNoteId,
    endNoteId,
    direction: "above",
  }
  return { score: { ...score, slurs: [...score.slurs, newSlur] } }
}

// ── setSlurDirection ──────────────────────────────────────────────────────────
// Flips a slur's placement above/below. No-op (same score reference) for an unknown id.

export function setSlurDirection(
  score: Score,
  slurId: string,
  direction: "above" | "below",
): { score: Score } {
  if (!score.slurs.some((s) => s.id === slurId)) return { score }
  return {
    score: {
      ...score,
      slurs: score.slurs.map((s) => (s.id === slurId ? { ...s, direction } : s)),
    },
  }
}

// ── removeSlurById ────────────────────────────────────────────────────────────
// Removes only the slur, leaving the underlying notes untouched.

export function removeSlurById(score: Score, slurId: string): { score: Score } {
  if (!score.slurs.some((s) => s.id === slurId)) return { score }
  return { score: { ...score, slurs: score.slurs.filter((s) => s.id !== slurId) } }
}
