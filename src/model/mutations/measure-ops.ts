import type { Score, Measure, Slur, Annotation } from "../types"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { remapNoteIds } from "../accessors/note-factory"
import { partById, measureAtCursor } from "../accessors/access"
import { groupHeadAndSize } from "./navigation"
import type { MutationResult } from "./entry"
import type { CursorPosition, EditorState } from "../../store/useEditorStore"

// ── Measure-level operations: insert / delete / duplicate / line breaks /
//    multi-rest collapse (M2b + M7) ───────────────────────────────────────────

// Shared index-shift bookkeeping for inserting a measure at `insertAt`: bumps every
// Score.lineBreaks entry and Annotation.measureIndex anchor at or after insertAt by one.
// Measure.index itself is re-indexed separately by each caller (it maps 1:1 to array position).
// Shared by insertMeasureAfterCursor and duplicateMeasure so their bookkeeping never diverges.
function shiftMeasureIndicesForInsert(
  score: Score,
  insertAt: number,
): { lineBreaks: number[]; annotations: Annotation[] } {
  return {
    lineBreaks: score.lineBreaks.map((i) => (i >= insertAt ? i + 1 : i)),
    annotations: score.annotations.map((a) =>
      a.measureIndex >= insertAt ? { ...a, measureIndex: a.measureIndex + 1 } : a
    ),
  }
}

export function insertMeasureAfterCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex } = cursor
  const insertAt = measureIndex + 1
  const totalAfter = (score.parts[0]?.measures.length ?? 0)

  const newParts = score.parts.map((p) => {
    const newMeasures = [...p.measures]
    const barlineEnd = insertAt >= totalAfter ? "final" : "normal"
    const newM = createMeasure(insertAt, score.timeSignature, barlineEnd)

    // Fix barline of the measure before insert point
    if (insertAt > 0 && insertAt <= newMeasures.length) {
      const prev = newMeasures[insertAt - 1]
      if (prev.barlineEnd === "final") {
        newMeasures[insertAt - 1] = { ...prev, barlineEnd: "normal" }
      }
    }

    newMeasures.splice(insertAt, 0, newM)
    // Re-index
    return { ...p, measures: newMeasures.map((m, i) => ({ ...m, index: i })) }
  })

  const shifted = shiftMeasureIndicesForInsert(score, insertAt)
  const newCursor: CursorPosition = { partId, measureIndex: insertAt, noteIndex: 0 }
  return {
    score: { ...score, parts: newParts, lineBreaks: shifted.lineBreaks, annotations: shifted.annotations },
    newCursor,
  }
}

// ── deleteMeasureAtCursor ────────────────────────────────────────────────────

// Symmetric counterpart of shiftMeasureIndicesForInsert: entries pointing past the
// deleted measure shift down by one; entries pointing AT it are dropped (the anchor
// measure no longer exists — note-anchored annotations there reference deleted notes
// anyway, and a forced break at the deleted measure has no measure left to break before).
function shiftMeasureIndicesForDelete(
  score: Score,
  deletedIndex: number,
): { lineBreaks: number[]; annotations: Annotation[] } {
  return {
    lineBreaks: score.lineBreaks
      .filter((i) => i !== deletedIndex)
      .map((i) => (i > deletedIndex ? i - 1 : i)),
    annotations: score.annotations
      .filter((a) => a.measureIndex !== deletedIndex)
      .map((a) => (a.measureIndex > deletedIndex ? { ...a, measureIndex: a.measureIndex - 1 } : a)),
  }
}

export function deleteMeasureAtCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex } = cursor
  const totalMeasures = score.parts[0]?.measures.length ?? 0
  if (totalMeasures <= 1) return { score, newCursor: cursor }  // can't delete last measure

  // Note IDs living in the deleted measure column (every part) — their slur/annotation/
  // lyric references must not survive as orphans.
  const deletedNoteIds: string[] = []
  for (const p of score.parts) {
    const m = p.measures[measureIndex]
    if (m) for (const n of m.notes) deletedNoteIds.push(n.id)
  }

  const newParts = score.parts.map((p) => {
    const newMeasures = p.measures.filter((_, i) => i !== measureIndex)
    // Ensure last measure has final barline
    if (newMeasures.length > 0) {
      const last = newMeasures[newMeasures.length - 1]
      if (last.barlineEnd !== "final") {
        newMeasures[newMeasures.length - 1] = { ...last, barlineEnd: "final" }
      }
    }
    return { ...p, measures: newMeasures.map((m, i) => ({ ...m, index: i })) }
  })

  const newMeasureCount = newParts[0]?.measures.length ?? 0
  const newMeasureIdx = Math.min(measureIndex, newMeasureCount - 1)
  const part = newParts.find((p) => p.id === partId)
  const measure = part?.measures[newMeasureIdx]
  const noteIndex = Math.min(cursor.noteIndex, (measure?.notes.length ?? 1) - 1)

  // Index bookkeeping (lineBreaks + annotation anchors), then orphan-reference
  // detachment — see the score-mutations spec's "Measure-level mutations" requirement.
  const shifted = shiftMeasureIndicesForDelete(score, measureIndex)
  const deletedIdSet = new Set(deletedNoteIds)
  const nextScore: Score = {
    ...score,
    parts: newParts.map((p) => ({
      ...p,
      lyricLines: p.lyricLines.map((line) => {
        let changed = false
        const syllables = { ...line.syllables }
        for (const id of Object.keys(syllables)) {
          if (deletedIdSet.has(id)) {
            delete syllables[id]
            changed = true
          }
        }
        return changed ? { ...line, syllables } : line
      }),
    })),
    slurs: score.slurs.filter((s) => !deletedIdSet.has(s.startNoteId) && !deletedIdSet.has(s.endNoteId)),
    annotations: shifted.annotations.filter((a) => a.noteId === null || !deletedIdSet.has(a.noteId)),
    lineBreaks: shifted.lineBreaks,
  }

  const newCursor: CursorPosition = { partId, measureIndex: newMeasureIdx, noteIndex: Math.max(0, noteIndex) }
  return { score: nextScore, newCursor }
}

// ── measureHasNonRest ─────────────────────────────────────────────────────────

export function measureHasNonRest(score: Score, partId: string, measureIndex: number): boolean {
  const part = partById(score, partId)
  if (!part) return false
  const measure = part.measures[measureIndex]
  if (!measure) return false
  return measure.notes.some((n) => n.type === "note" || n.type === "dot")
}

// ── Duplicate measure (M7) ───────────────────────────────────────────────────
// Column-wise: clones measureIndex across every part into insertAt = measureIndex + 1.
// keyChange/timeSignatureChange are point events and are deliberately NOT copied.

export function duplicateMeasure(score: Score, measureIndex: number): MutationResult {
  const insertAt = measureIndex + 1
  const totalAfter = score.parts[0]?.measures.length ?? 0

  const idMapByPart = new Map<string, Record<string, string>>()
  const newNotesByPart = new Map<string, Score["parts"][number]["measures"][number]["notes"]>()

  for (const part of score.parts) {
    const measure = part.measures[measureIndex]
    if (!measure) continue
    const { notes, idMap } = remapNoteIds(measure.notes)
    idMapByPart.set(part.id, idMap)
    newNotesByPart.set(part.id, notes)
  }

  const newParts = score.parts.map((part) => {
    const measure = part.measures[measureIndex]
    if (!measure) return part

    const duplicated: Measure = {
      index: insertAt,
      notes: newNotesByPart.get(part.id) ?? [],
      barlineEnd: insertAt >= totalAfter ? "final" : measure.barlineEnd,
      timeSignatureChange: null,
      keyChange: null,
      collapsed: false,
      collapseGroupSize: null,
    }

    const newMeasures = [...part.measures]
    if (insertAt > 0 && insertAt <= newMeasures.length) {
      const prev = newMeasures[insertAt - 1]
      if (prev.barlineEnd === "final") newMeasures[insertAt - 1] = { ...prev, barlineEnd: "normal" }
    }
    newMeasures.splice(insertAt, 0, duplicated)

    const idMap = idMapByPart.get(part.id) ?? {}
    const lyricLines = part.lyricLines.map((line) => {
      const syllables = { ...line.syllables }
      for (const [oldId, newId] of Object.entries(idMap)) {
        if (oldId in line.syllables) syllables[newId] = line.syllables[oldId]
      }
      return { ...line, syllables }
    })

    return { ...part, measures: newMeasures.map((m, i) => ({ ...m, index: i })), lyricLines }
  })

  const newSlurs: Slur[] = []
  for (const slur of score.slurs) {
    const sourcePart = partById(score, slur.partId)
    const measure = sourcePart?.measures[measureIndex]
    const idMap = idMapByPart.get(slur.partId)
    if (!measure || !idMap) continue
    const idSet = new Set(measure.notes.map((n) => n.id))
    if (idSet.has(slur.startNoteId) && idSet.has(slur.endNoteId)) {
      newSlurs.push({
        id: makeId(),
        partId: slur.partId,
        startNoteId: idMap[slur.startNoteId],
        endNoteId: idMap[slur.endNoteId],
        direction: slur.direction,
      })
    }
  }

  const newAnnotations: Annotation[] = []
  for (const a of score.annotations) {
    if (a.measureIndex !== measureIndex) continue
    let noteId: string | null = null
    if (a.noteId !== null) {
      const idMap = a.partId ? idMapByPart.get(a.partId) : undefined
      const remapped = idMap?.[a.noteId]
      if (!remapped) continue
      noteId = remapped
    }
    newAnnotations.push({ ...a, id: makeId(), measureIndex: insertAt, noteId })
  }

  const shifted = shiftMeasureIndicesForInsert(score, insertAt)
  const newCursor: CursorPosition = { partId: score.parts[0]?.id ?? "", measureIndex: insertAt, noteIndex: 0 }

  return {
    score: {
      ...score,
      parts: newParts,
      lineBreaks: shifted.lineBreaks,
      annotations: [...shifted.annotations, ...newAnnotations],
      slurs: [...score.slurs, ...newSlurs],
    },
    newCursor,
  }
}

// ── Manual line break (M7 / M7.5-fix "after bar N" UI mapping, design D4) ────────
// Storage semantics are unchanged: an index in Score.lineBreaks means "this measure
// starts a new row." toggleLineBreak is the raw primitive over that stored index — the
// `↵` marker's own data-hit carries the stored index directly, so marker click/remove
// keeps calling this unchanged. The UI reads "break after bar N," so every OTHER toggle
// surface (Ctrl+Shift+Enter on the cursor's bar, the context-menu item) goes through
// toggleLineBreakAfterMeasure, which maps bar N to stored index N+1.

export function toggleLineBreak(score: Score, measureIndex: number): { score: Score } {
  if (measureIndex <= 0) return { score }
  const has = score.lineBreaks.includes(measureIndex)
  const lineBreaks = has
    ? score.lineBreaks.filter((i) => i !== measureIndex)
    : [...score.lineBreaks, measureIndex].sort((a, b) => a - b)
  return { score: { ...score, lineBreaks } }
}

// Maps the UI-facing "break after bar N" gesture to the Score.lineBreaks stored index,
// block-aware (design D6): a collapsed multi-rest block is atomic — it can only ever break
// BEFORE its own start, never mid-group. If either the target bar N itself or the naive
// stored index N+1 falls inside a collapsed group, the stored index is redirected to that
// group's head — "this block starts a new row" — so the stored index, the `↵` marker
// position, and reflow all agree, and it survives a later expand without breaking
// mid-former-block. Returns null on the part's last measure (no next bar to push into a
// new row). Exported so the context-menu label check (App.tsx) can never diverge from what
// the toggle itself actually stores.
export function resolveLineBreakAfterMeasureStoredIndex(score: Score, measureIndex: number): number | null {
  const lastIndex = (score.parts[0]?.measures.length ?? 0) - 1
  if (measureIndex >= lastIndex) return null
  const part0 = score.parts[0]
  const naiveStored = measureIndex + 1
  if (!part0) return naiveStored
  const group = groupHeadAndSize(part0, measureIndex) ?? groupHeadAndSize(part0, naiveStored)
  return group ? group.headIndex : naiveStored
}

// UI-facing "break after bar N" toggle.
export function toggleLineBreakAfterMeasure(score: Score, measureIndex: number): { score: Score } {
  const stored = resolveLineBreakAfterMeasureStoredIndex(score, measureIndex)
  if (stored === null) return { score }
  return toggleLineBreak(score, stored)
}

// ── Multi-rest collapse/expand (M7) ──────────────────────────────────────────
// Measure-column scope: Mode A's aligned barlines make per-part collapse geometrically
// impossible, so the precondition (and the collapsed/collapseGroupSize flags) always apply
// uniformly across every part.

export type CollapseRejectReason = "not-all-rest" | "structural-event-in-range" | "invalid-range"

// Shared collapse/expand command resolution — dispatched by both the Ctrl+Shift+M
// keyboard shortcut and the toolbar collapse button so the two can never diverge.
// "expand" wins when the cursor sits on a collapsed block; otherwise the selection's
// measure-column range becomes a "collapse" action.
export type CollapseAction =
  | { kind: "expand"; measureIndex: number }
  | { kind: "collapse"; startIndex: number; count: number }
  | { kind: "none" }

export function resolveCollapseAction(score: Score, editorState: EditorState): CollapseAction {
  const { cursorPosition, selection, selectionAnchor, activePart } = editorState
  if (cursorPosition && measureAtCursor(score, cursorPosition)?.collapsed) {
    return { kind: "expand", measureIndex: cursorPosition.measureIndex }
  }
  if (!selection || selection.length === 0) return { kind: "none" }
  const partId = selectionAnchor?.partId ?? cursorPosition?.partId ?? activePart
  const part = partId ? partById(score, partId) : undefined
  if (!part) return { kind: "none" }
  const selectionSet = new Set(selection)
  const measureIdxs = part.measures
    .filter((m) => m.notes.some((n) => selectionSet.has(n.id)))
    .map((m) => m.index)
  if (measureIdxs.length === 0) return { kind: "none" }
  const start = Math.min(...measureIdxs)
  const end = Math.max(...measureIdxs)
  return { kind: "collapse", startIndex: start, count: end - start + 1 }
}

export function collapseMeasures(
  score: Score,
  startIndex: number,
  count: number,
): { score: Score; rejected?: CollapseRejectReason } {
  if (count < 1) return { score, rejected: "invalid-range" }
  const endIndex = startIndex + count - 1

  for (const part of score.parts) {
    for (let i = startIndex; i <= endIndex; i++) {
      const measure = part.measures[i]
      if (!measure) return { score, rejected: "invalid-range" }
      const allRest = measure.notes.every((n) => n.voice !== 1 || n.type === "rest")
      if (!allRest) return { score, rejected: "not-all-rest" }
      if (measure.keyChange || measure.timeSignatureChange) return { score, rejected: "structural-event-in-range" }
      if (i < endIndex && measure.barlineEnd !== "normal") return { score, rejected: "structural-event-in-range" }
    }
  }

  const parts = score.parts.map((part) => ({
    ...part,
    measures: part.measures.map((m, i) => {
      if (i < startIndex || i > endIndex) return m
      return { ...m, collapsed: true, collapseGroupSize: i === startIndex ? count : null }
    }),
  }))

  return { score: { ...score, parts } }
}

// startIndex may point at any measure inside the group — the group's own start is located by
// walking backward to the nearest measure carrying a non-null collapseGroupSize.
export function expandMeasures(score: Score, startIndex: number): { score: Score } {
  const part0 = score.parts[0]
  let groupStart = startIndex
  for (let i = startIndex; i >= 0; i--) {
    const m = part0?.measures[i]
    if (!m?.collapsed) break
    groupStart = i
    if (m.collapseGroupSize !== null) break
  }
  const groupSize = part0?.measures[groupStart]?.collapseGroupSize ?? 1
  const endIndex = groupStart + groupSize - 1

  const parts = score.parts.map((part) => ({
    ...part,
    measures: part.measures.map((m, i) =>
      i >= groupStart && i <= endIndex ? { ...m, collapsed: false, collapseGroupSize: null } : m
    ),
  }))

  return { score: { ...score, parts } }
}
