import type { Score, Part } from "../types"
import { partById, noteAtCursor } from "../accessors/access"
import type { CursorPosition } from "../../store/useEditorStore"

// A collapsed multi-rest block (M7) is a single navigation stop: only the group's head
// measure carries collapseGroupSize; interior measures just carry collapsed:true. This walks
// backward from any collapsed measure to find its group's head + size.
export function groupHeadAndSize(part: Part, measureIndex: number): { headIndex: number; size: number } | null {
  const m = part.measures[measureIndex]
  if (!m?.collapsed) return null
  if (m.collapseGroupSize !== null) return { headIndex: measureIndex, size: m.collapseGroupSize }
  for (let i = measureIndex - 1; i >= 0; i--) {
    const pm = part.measures[i]
    if (!pm.collapsed) break
    if (pm.collapseGroupSize !== null) return { headIndex: i, size: pm.collapseGroupSize }
  }
  return null
}

// ── moveCursor ───────────────────────────────────────────────────────────────

export function moveCursor(
  score: Score,
  cursor: CursorPosition,
  direction: "left" | "right" | "up" | "down",
): CursorPosition {
  const { partId, measureIndex, noteIndex } = cursor

  if (direction === "right" || direction === "left") {
    const part = partById(score, partId)
    if (!part) return cursor
    const delta = direction === "right" ? 1 : -1
    const measure = part.measures[measureIndex]
    const nextNoteIdx = noteIndex + delta

    if (direction === "right") {
      // Already on a collapsed block: any rightward move exits past its end in one step —
      // never stops on the block's own (hidden) individual rest positions.
      if (measure?.collapsed) {
        const group = groupHeadAndSize(part, measureIndex)
        const afterGroupIdx = group ? group.headIndex + group.size : measureIndex + 1
        return afterGroupIdx < part.measures.length ? { partId, measureIndex: afterGroupIdx, noteIndex: 0 } : cursor
      }
      if (nextNoteIdx < (measure?.notes.length ?? 0)) {
        return { partId, measureIndex, noteIndex: nextNoteIdx }
      }
      // Cross measure — landing on a collapsed measure always means its group head, which is
      // exactly measureIndex + 1 here (the head is always the first measure encountered).
      if (measureIndex + 1 < part.measures.length) {
        return { partId, measureIndex: measureIndex + 1, noteIndex: 0 }
      }
      return cursor  // clamp at end
    } else {
      if (measure?.collapsed) {
        const group = groupHeadAndSize(part, measureIndex)
        const headIdx = group?.headIndex ?? measureIndex
        if (headIdx <= 0) return cursor
        const prevMeasure = part.measures[headIdx - 1]
        return { partId, measureIndex: headIdx - 1, noteIndex: Math.max(0, prevMeasure.notes.length - 1) }
      }
      if (nextNoteIdx >= 0) {
        return { partId, measureIndex, noteIndex: nextNoteIdx }
      }
      // Cross measure
      if (measureIndex > 0) {
        const prevGroup = groupHeadAndSize(part, measureIndex - 1)
        if (prevGroup) return { partId, measureIndex: prevGroup.headIndex, noteIndex: 0 }
        const prevMeasure = part.measures[measureIndex - 1]
        return { partId, measureIndex: measureIndex - 1, noteIndex: Math.max(0, prevMeasure.notes.length - 1) }
      }
      return cursor  // clamp at start
    }
  }

  if (direction === "up" || direction === "down") {
    const visibleParts = score.parts.filter((p) => p.visible)
    const currentIdx = visibleParts.findIndex((p) => p.id === partId)
    if (currentIdx < 0) return cursor
    const targetIdx = direction === "up" ? currentIdx - 1 : currentIdx + 1
    if (targetIdx < 0 || targetIdx >= visibleParts.length) return cursor
    const targetPart = visibleParts[targetIdx]
    const targetMeasure = targetPart.measures[measureIndex]
    if (!targetMeasure) return cursor
    const clampedNoteIdx = Math.min(noteIndex, targetMeasure.notes.length - 1)
    return { partId: targetPart.id, measureIndex, noteIndex: Math.max(0, clampedNoteIdx) }
  }

  return cursor
}

export function moveToNextMeasure(score: Score, cursor: CursorPosition): CursorPosition {
  const { partId, measureIndex } = cursor
  const part = partById(score, partId)
  if (!part) return cursor
  const curMeasure = part.measures[measureIndex]
  let nextMeasureIdx = measureIndex + 1
  if (curMeasure?.collapsed) {
    const group = groupHeadAndSize(part, measureIndex)
    if (group) nextMeasureIdx = group.headIndex + group.size
  }
  if (nextMeasureIdx >= part.measures.length) return cursor
  return { partId, measureIndex: nextMeasureIdx, noteIndex: 0 }
}

export function moveToPrevMeasure(score: Score, cursor: CursorPosition): CursorPosition {
  const { partId, measureIndex } = cursor
  if (measureIndex <= 0) return cursor
  const part = partById(score, partId)
  const prevMeasure = part?.measures[measureIndex - 1]
  if (part && prevMeasure?.collapsed) {
    const group = groupHeadAndSize(part, measureIndex - 1)
    return { partId, measureIndex: group?.headIndex ?? measureIndex - 1, noteIndex: 0 }
  }
  return { partId, measureIndex: measureIndex - 1, noteIndex: 0 }
}

// ── Note-sequence resolution ──────────────────────────────────────────────────
// Returns an ordered flat list of note IDs for the given part + voice across all measures.

export function resolveNoteSequence(score: Score, partId: string, voice: number): string[] {
  const part = partById(score, partId)
  if (!part) return []
  const ids: string[] = []
  for (const measure of part.measures) {
    for (const note of measure.notes) {
      if (note.voice === voice) ids.push(note.id)
    }
  }
  return ids
}

// Resolve a note ID to a CursorPosition within the given part.
export function noteIdToCursorPosition(score: Score, partId: string, noteId: string): CursorPosition | null {
  const part = partById(score, partId)
  if (!part) return null
  for (let mi = 0; mi < part.measures.length; mi++) {
    const m = part.measures[mi]
    for (let ni = 0; ni < m.notes.length; ni++) {
      if (m.notes[ni].id === noteId) return { partId, measureIndex: mi, noteIndex: ni }
    }
  }
  return null
}

// Advance one slot in a pre-built ID sequence, returning the new position and
// its index in the sequence. Returns null if currentId is not in seq or already at boundary.
export function stepInSequence(
  score: Score,
  partId: string,
  seq: string[],
  currentId: string,
  direction: "next" | "prev",
): { pos: CursorPosition; newIdx: number } | null {
  const idx = seq.indexOf(currentId)
  if (idx < 0) return null
  const newIdx = direction === "next"
    ? Math.min(idx + 1, seq.length - 1)
    : Math.max(idx - 1, 0)
  if (newIdx === idx) return null
  const pos = noteIdToCursorPosition(score, partId, seq[newIdx])
  if (!pos) return null
  return { pos, newIdx }
}

// Move a cursor one slot forward/back over the all-slots ordered sequence (notes,
// rests, dots) of the cursor's part+voice. Clamps at the part boundary (no wrap).
// Shared engine behind annotation-mode and lyrics-mode slot navigation, which have
// identical stepping semantics; both public names are kept as aliases.
export function cursorSlotStep(
  score: Score,
  cursor: CursorPosition,
  direction: "next" | "prev",
): CursorPosition {
  const curNote = noteAtCursor(score, cursor)
  if (!curNote) return cursor
  const seq = resolveNoteSequence(score, cursor.partId, curNote.voice)
  const step = stepInSequence(score, cursor.partId, seq, curNote.id, direction)
  return step?.pos ?? cursor
}

export const annotationCursorStep = cursorSlotStep
export const lyricCursorStep = cursorSlotStep
