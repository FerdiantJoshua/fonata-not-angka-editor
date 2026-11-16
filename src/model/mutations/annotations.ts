import type { Score, Annotation, AnnotationType, KeyChange } from "../types"
import { makeId } from "../accessors/id"
import { dropChordsPastChangedLengths } from "./chords"

// ── Annotation mutations ─────────────────────────────────────────────────────
// Anchored by { partId, measureIndex, noteId }. No `keyChange` type — those go via setMeasureKeyChange.

export interface CreateAnnotationOptions {
  partId: string | null
  measureIndex: number
  noteId: string | null
  endNoteId?: string | null
  type: AnnotationType
  value: string
  italic?: boolean
  bold?: boolean
}

export function createAnnotation(score: Score, opts: CreateAnnotationOptions): { score: Score; id: string } {
  const id = makeId()
  const annotation: Annotation = {
    id,
    partId: opts.partId,
    measureIndex: opts.measureIndex,
    noteId: opts.noteId,
    endNoteId: opts.endNoteId ?? null,
    type: opts.type,
    value: opts.value,
    italic: opts.italic ?? false,
    bold: opts.bold ?? false,
  }
  return { score: { ...score, annotations: [...score.annotations, annotation] }, id }
}

// Creates a hairpin span. Swaps reversed endpoints, refuses cross-part spans (no-op, id: null),
// allows startNoteId === endNoteId (single-note hairpin).
export function createHairpin(
  score: Score,
  bandPartId: string | null,
  measureIndex: number,
  startNoteId: string,
  endNoteId: string,
  value: "cresc" | "dim" = "cresc",
): { score: Score; id: string | null } {
  function ownerOf(noteId: string): string | null {
    for (const p of score.parts) {
      if (p.measures.some((m) => m.notes.some((n) => n.id === noteId))) return p.id
    }
    return null
  }
  const startOwner = ownerOf(startNoteId)
  const endOwner = ownerOf(endNoteId)
  if (!startOwner || !endOwner || startOwner !== endOwner) return { score, id: null }

  const part = score.parts.find((p) => p.id === startOwner)!
  const flat = part.measures.flatMap((m) => m.notes.map((n) => n.id))
  let noteId = startNoteId
  let endId = endNoteId
  if (flat.indexOf(noteId) > flat.indexOf(endId)) {
    ;[noteId, endId] = [endId, noteId]
  }

  const result = createAnnotation(score, {
    partId: bandPartId,
    measureIndex,
    noteId,
    endNoteId: endId,
    type: "hairpin",
    value,
    italic: false,
  })
  return { score: result.score, id: result.id }
}

// Replace the value of an existing dynamic at the same { partId, measureIndex, noteId },
// else create a new dynamic annotation. Returns the affected annotation's id.
export function upsertDynamic(
  score: Score,
  slot: { partId: string | null; measureIndex: number; noteId: string | null },
  value: string,
): { score: Score; id: string } {
  const existing = score.annotations.find(
    (a) =>
      a.type === "dynamic" &&
      a.partId === slot.partId &&
      a.measureIndex === slot.measureIndex &&
      a.noteId === slot.noteId,
  )
  if (existing) {
    return {
      score: {
        ...score,
        annotations: score.annotations.map((a) => (a.id === existing.id ? { ...a, value } : a)),
      },
      id: existing.id,
    }
  }
  return createAnnotation(score, { ...slot, type: "dynamic", value, italic: false })
}

// A rehearsal mark's text is 1 to REHEARSAL_TEXT_MAX_LENGTH characters. A value outside that is
// ignored (the mark keeps its text), so clearing the field never stores an empty mark.
export function updateAnnotation(
  score: Score,
  id: string,
  patch: { value?: string; italic?: boolean; bold?: boolean },
): { score: Score } {
  const target = score.annotations.find((a) => a.id === id)
  if (target?.type === "rehearsal" && patch.value !== undefined && !isValidRehearsalText(patch.value)) {
    if (patch.italic === undefined && patch.bold === undefined) return { score }
    patch = { ...patch, value: undefined }
  }
  return {
    score: {
      ...score,
      annotations: score.annotations.map((a) =>
        a.id !== id
          ? a
          : {
              ...a,
              value: patch.value ?? a.value,
              italic: patch.italic ?? a.italic,
              bold: patch.bold ?? a.bold ?? false,
            },
      ),
    },
  }
}

export function deleteAnnotation(score: Score, id: string): { score: Score } {
  return { score: { ...score, annotations: score.annotations.filter((a) => a.id !== id) } }
}

// Horizontal = slot (noteId/measureIndex), vertical = band (partId null for system, else that part).
// A rehearsal mark is never re-anchored: it stays on its measure, in its own band.
export function reanchorAnnotation(
  score: Score,
  id: string,
  target: { partId: string | null; measureIndex: number; noteId: string | null },
): { score: Score } {
  if (score.annotations.find((a) => a.id === id)?.type === "rehearsal") return { score }
  return {
    score: {
      ...score,
      annotations: score.annotations.map((a) =>
        a.id === id ? { ...a, partId: target.partId, measureIndex: target.measureIndex, noteId: target.noteId } : a
      ),
    },
  }
}

// Find the annotation anchored at a slot, optionally filtered by type.
// partId null = system band (above all parts).
export function findAnnotationAtSlot(
  score: Score,
  partId: string | null,
  measureIndex: number,
  noteId: string | null,
  type?: AnnotationType,
): Annotation | undefined {
  for (let i = score.annotations.length - 1; i >= 0; i--) {
    const a = score.annotations[i];
    if (
      a.partId === partId &&
      a.measureIndex === measureIndex &&
      a.noteId === noteId &&
      (type === undefined || a.type === type)
    ) {
      return a;
    }
  }
  return undefined;
}

// Never touches Score.tonicMode — the tonic mode is localized to the KeyChange object (see effectiveTonicMode).
export function setMeasureKeyChange(
  score: Score,
  measureIndex: number,
  change: KeyChange | null,
): { score: Score } {
  return {
    score: {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) =>
        i === measureIndex ? { ...mp, keyChange: change } : mp
      ),
    },
  }
}

// Never touches notes — content that falls out of sync with the new meter is only flagged, never blocked.
// Chords are the exception: one at or past a measure's new expected length is deleted (v3.8).
export function setMeasureTimeSignatureChange(
  score: Score,
  measureIndex: number,
  ts: { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null,
): { score: Score } {
  const next: Score = {
    ...score,
    measureProperties: score.measureProperties.map((mp, i) =>
      i === measureIndex ? { ...mp, timeSignatureChange: ts } : mp
    ),
  }
  return { score: dropChordsPastChangedLengths(score, next) }
}

// ── Rehearsal marks (v3.8) ────────────────────────────────────────────────────
// A "rehearsal" annotation: partId / noteId / endNoteId all null, 1-4 characters, one per measure.

export const REHEARSAL_TEXT_MAX_LENGTH = 4
const DEFAULT_REHEARSAL_TEXT = "A"
const LETTERS_IN_ALPHABET = 26

export function isValidRehearsalText(text: string): boolean {
  return text.length >= 1 && text.length <= REHEARSAL_TEXT_MAX_LENGTH
}

export function rehearsalMarkAt(score: Score, measureIndex: number): Annotation | undefined {
  return score.annotations.find((a) => a.type === "rehearsal" && a.measureIndex === measureIndex)
}

// The letter sequence after `letters`: A -> B, Z -> AA, AZ -> BA. Case follows the first letter.
function nextLetterSequence(letters: string): string {
  const base = letters[0] === letters[0].toLowerCase() ? "a".charCodeAt(0) : "A".charCodeAt(0)
  const digits = Array.from(letters.toUpperCase()).map((letter) => letter.charCodeAt(0) - "A".charCodeAt(0))
  let position = digits.length - 1
  while (position >= 0 && digits[position] === LETTERS_IN_ALPHABET - 1) {
    digits[position] = 0
    position -= 1
  }
  if (position >= 0) digits[position] += 1
  else digits.unshift(0)
  return digits.map((digit) => String.fromCharCode(base + digit)).join("")
}

// Text for a new mark at measureIndex, from the closest earlier mark in measure order:
//   letters -> the next sequence (A -> B, Z -> AA)
//   number  -> number + 1
//   other text, no earlier mark, or a result longer than 4 characters -> "A"
// Existing marks are never renumbered.
export function suggestRehearsalText(score: Score, measureIndex: number): string {
  let previous: Annotation | undefined
  for (const a of score.annotations) {
    if (a.type !== "rehearsal" || a.measureIndex >= measureIndex) continue
    if (!previous || a.measureIndex > previous.measureIndex) previous = a
  }
  if (!previous) return DEFAULT_REHEARSAL_TEXT
  let suggestion = DEFAULT_REHEARSAL_TEXT
  if (/^[A-Za-z]+$/.test(previous.value)) suggestion = nextLetterSequence(previous.value)
  else if (/^[0-9]+$/.test(previous.value)) suggestion = String(Number(previous.value) + 1)
  return isValidRehearsalText(suggestion) ? suggestion : DEFAULT_REHEARSAL_TEXT
}

// Toolbar "Rehearsal mark": the measure's existing mark (same score, nothing created), else a
// new one with a suggested text. Either way `id` is the mark to select.
export function addRehearsalMark(score: Score, measureIndex: number): { score: Score; id: string } {
  const existing = rehearsalMarkAt(score, measureIndex)
  if (existing) return { score, id: existing.id }
  return createAnnotation(score, {
    partId: null,
    measureIndex,
    noteId: null,
    endNoteId: null,
    type: "rehearsal",
    value: suggestRehearsalText(score, measureIndex),
    italic: false,
  })
}
