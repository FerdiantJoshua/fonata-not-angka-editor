import type { Score, Annotation, AnnotationType, KeyChange } from "../types"
import { makeId } from "../accessors/id"

// ── Annotation mutations (M5) ───────────────────────────────────────────────────
// All pure: return a new Score, never mutate in place. Annotations live in
// score.annotations and are anchored by { partId, measureIndex, noteId }. The
// `keyChange` type does NOT exist — key changes are written via setMeasureKeyChange.

export interface CreateAnnotationOptions {
  partId: string | null
  measureIndex: number
  noteId: string | null
  type: AnnotationType
  value: string
  italic?: boolean
}

export function createAnnotation(score: Score, opts: CreateAnnotationOptions): { score: Score; id: string } {
  const id = makeId()
  const annotation: Annotation = {
    id,
    partId: opts.partId,
    measureIndex: opts.measureIndex,
    noteId: opts.noteId,
    type: opts.type,
    value: opts.value,
    italic: opts.italic ?? false,
  }
  return { score: { ...score, annotations: [...score.annotations, annotation] }, id }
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
  patch: { value?: string; italic?: boolean },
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
            },
      ),
    },
  }
}

export function deleteAnnotation(score: Score, id: string): { score: Score } {
  return { score: { ...score, annotations: score.annotations.filter((a) => a.id !== id) } }
}

// Re-anchors an existing annotation to a new slot/band — the mutation behind mouse
// drag-to-reposition (M7.5 §3.11): horizontal = slot (noteId/measureIndex), vertical =
// band (partId null for system, else that part). One undo step, applied on drop only.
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

// Write or clear Measure.keyChange at a measure index across every part (measures are
// mirrored across parts). Never touches score.annotations or Score.tonicMode — the
// change's tonic mode is localized to the KeyChange object itself (see effectiveTonicMode).
export function setMeasureKeyChange(
  score: Score,
  measureIndex: number,
  change: KeyChange | null,
): { score: Score } {
  return {
    score: {
      ...score,
      parts: score.parts.map((p) => ({
        ...p,
        measures: p.measures.map((m, i) => (i === measureIndex ? { ...m, keyChange: change } : m)),
      })),
    },
  }
}

// Write or clear Measure.timeSignatureChange at a measure index across every part (measures
// are mirrored across parts) — sibling to setMeasureKeyChange. Never touches notes or
// annotations: existing content in a re-metered measure may fall out of sync with the new
// meter, but per M6 behavior it only flags (computeInvalidMeasures), never blocks (design D8).
export function setMeasureTimeSignatureChange(
  score: Score,
  measureIndex: number,
  ts: { numerator: number; denominator: number } | null,
): { score: Score } {
  return {
    score: {
      ...score,
      parts: score.parts.map((p) => ({
        ...p,
        measures: p.measures.map((m, i) => (i === measureIndex ? { ...m, timeSignatureChange: ts } : m)),
      })),
    },
  }
}
