import type { Score, Annotation, AnnotationType, KeyChange } from "../types"
import { makeId } from "../accessors/id"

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

export function updateAnnotation(
  score: Score,
  id: string,
  patch: { value?: string; italic?: boolean; bold?: boolean },
): { score: Score } {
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
export function reanchorAnnotation(
  score: Score,
  id: string,
  target: { partId: string | null; measureIndex: number; noteId: string | null },
): { score: Score } {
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
export function setMeasureTimeSignatureChange(
  score: Score,
  measureIndex: number,
  ts: { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null,
): { score: Score } {
  return {
    score: {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) =>
        i === measureIndex ? { ...mp, timeSignatureChange: ts } : mp
      ),
    },
  }
}
