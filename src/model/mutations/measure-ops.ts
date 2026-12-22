import type { Score, Measure, MeasureProperty, Slur, Annotation, Volta, BarlineType, ChordSymbol, MidBarBreak } from "../types"
import { createMeasure, createMeasureProperty } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { remapNoteIds } from "../accessors/note-factory"
import { partById, measureAtCursor, measureCount, displayBarNumber } from "../accessors/access"
import { groupHeadAndSize } from "./navigation"
import { shiftChordsForMeasureInsert, shiftChordsForMeasureDelete, copyChordsOfMeasure } from "./chords"
import type { MutationResult } from "./entry"
import type { CursorPosition, EditorState } from "../../store/useEditorStore"

// ── Measure-level operations: insert / delete / duplicate / line breaks / multi-rest collapse ──

// A measure inserted at insertAt widens any volta range it lands inside, and shifts a range
// that starts at or after it — identical to how lineBreaks/annotations shift above.
function shiftVoltasForInsert(voltas: Volta[], insertAt: number): Volta[] {
  return voltas.map((v) => {
    if (insertAt <= v.startIndex) return { ...v, startIndex: v.startIndex + 1, endIndex: v.endIndex + 1 }
    if (insertAt <= v.endIndex) return { ...v, endIndex: v.endIndex + 1 }
    return v
  })
}

// Shared by insertMeasureAfterCursor and duplicateMeasure so their bookkeeping never diverges.
function shiftMeasureIndicesForInsert(
  score: Score,
  insertAt: number,
): { lineBreaks: number[]; pageBreaks: number[]; annotations: Annotation[]; voltas: Volta[]; chords: ChordSymbol[]; midBarBreaks: MidBarBreak[] } {
  return {
    midBarBreaks: score.midBarBreaks.map((b) => (b.measureIndex >= insertAt ? { ...b, measureIndex: b.measureIndex + 1 } : b)),
    lineBreaks: score.lineBreaks.map((i) => (i >= insertAt ? i + 1 : i)),
    pageBreaks: score.pageBreaks.map((i) => (i >= insertAt ? i + 1 : i)),
    annotations: score.annotations.map((a) =>
      a.measureIndex >= insertAt ? { ...a, measureIndex: a.measureIndex + 1 } : a
    ),
    voltas: shiftVoltasForInsert(score.voltas, insertAt),
    chords: shiftChordsForMeasureInsert(score.chords, insertAt),
  }
}

export function insertMeasureAfterCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex } = cursor
  const insertAt = measureIndex + 1
  const totalAfter = measureCount(score)
  const barlineEnd = insertAt >= totalAfter ? "final" : "normal"

  const newParts = score.parts.map((p) => {
    const newMeasures = [...p.measures]
    const newM = createMeasure(score.timeSignature)
    newMeasures.splice(insertAt, 0, newM)
    return { ...p, measures: newMeasures }
  })

  const newMeasureProperties = [...score.measureProperties]
  // Fix barline of the measure before insert point
  if (insertAt > 0 && insertAt <= newMeasureProperties.length) {
    const prev = newMeasureProperties[insertAt - 1]
    if (prev.barlineEnd === "final") {
      newMeasureProperties[insertAt - 1] = { ...prev, barlineEnd: "normal" }
    }
  }
  newMeasureProperties.splice(insertAt, 0, createMeasureProperty(barlineEnd))

  const shifted = shiftMeasureIndicesForInsert(score, insertAt)
  const newCursor: CursorPosition = { partId, measureIndex: insertAt, noteIndex: 0 }
  return {
    score: {
      ...score,
      parts: newParts,
      measureProperties: newMeasureProperties,
      lineBreaks: shifted.lineBreaks,
      pageBreaks: shifted.pageBreaks,
      midBarBreaks: shifted.midBarBreaks,
      annotations: shifted.annotations,
      voltas: shifted.voltas,
      chords: shifted.chords,
    },
    newCursor,
  }
}

// ── deleteMeasureAtCursor ────────────────────────────────────────────────────

// Deleting a measure narrows a volta range that contained it, and drops a range that would
// become empty as a result — mirroring shiftAnnotationsForDelete's clamp-then-drop shape.
function shiftVoltasForDelete(voltas: Volta[], deletedIndex: number): Volta[] {
  return voltas
    .map((v): Volta | null => {
      if (deletedIndex < v.startIndex) return { ...v, startIndex: v.startIndex - 1, endIndex: v.endIndex - 1 }
      if (deletedIndex > v.endIndex) return v
      // deletedIndex falls inside [startIndex, endIndex]
      if (v.startIndex === v.endIndex) return null
      return { ...v, endIndex: v.endIndex - 1 }
    })
    .filter((v): v is Volta => v !== null)
}

// Symmetric to shiftMeasureIndicesForInsert: entries past the deleted measure shift down; entries AT it are dropped.
function shiftMeasureIndicesForDelete(
  score: Score,
  deletedIndex: number,
): { lineBreaks: number[]; pageBreaks: number[]; voltas: Volta[]; midBarBreaks: MidBarBreak[] } {
  return {
    midBarBreaks: score.midBarBreaks
      .filter((b) => b.measureIndex !== deletedIndex)
      .map((b) => (b.measureIndex > deletedIndex ? { ...b, measureIndex: b.measureIndex - 1 } : b)),
    lineBreaks: score.lineBreaks
      .filter((i) => i !== deletedIndex)
      .map((i) => (i > deletedIndex ? i - 1 : i)),
    pageBreaks: score.pageBreaks
      .filter((i) => i !== deletedIndex)
      .map((i) => (i > deletedIndex ? i - 1 : i)),
    voltas: shiftVoltasForDelete(score.voltas, deletedIndex),
  }
}

// Point annotations detach on note delete, same as slurs/lyrics. Span annotations (non-null
// endNoteId) clamp instead: a deleted endpoint moves to the nearest surviving note in the span,
// removed only once the whole span is gone.
function shiftAnnotationsForDelete(score: Score, deletedIndex: number, deletedIdSet: Set<string>): Annotation[] {
  const clamped = score.annotations
    .map((a): Annotation | null => {
      if (a.endNoteId === null) {
        if (a.measureIndex === deletedIndex) return null
        if (a.noteId !== null && deletedIdSet.has(a.noteId)) return null
        return a
      }

      const ownerPart = score.parts.find((p) => p.measures.some((m) => m.notes.some((n) => n.id === a.noteId)))
      const allIds = ownerPart?.measures.flatMap((m) => m.notes.map((n) => n.id)) ?? []
      const startIdx = a.noteId !== null ? allIds.indexOf(a.noteId) : -1
      const endIdx = allIds.indexOf(a.endNoteId)
      if (!ownerPart || startIdx < 0 || endIdx < 0) {
        return a.measureIndex === deletedIndex ? null : a
      }

      const span = allIds.slice(startIdx, endIdx + 1)
      const survivors = span.filter((id) => !deletedIdSet.has(id))
      if (survivors.length === 0) return null

      const newNoteId = survivors[0]
      const newEndNoteId = survivors[survivors.length - 1]
      const newMeasureIndex =
        ownerPart.measures.findIndex((m) => m.notes.some((n) => n.id === newNoteId))
      return {
        ...a,
        noteId: newNoteId,
        endNoteId: newEndNoteId,
        measureIndex: newMeasureIndex >= 0 ? newMeasureIndex : a.measureIndex,
      }
    })
    .filter((a): a is Annotation => a !== null)

  return clamped.map((a) => (a.measureIndex > deletedIndex ? { ...a, measureIndex: a.measureIndex - 1 } : a))
}

export function deleteMeasureAtCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex } = cursor
  const totalMeasures = measureCount(score)
  if (totalMeasures <= 1) return { score, newCursor: cursor }  // can't delete last measure

  // Their slur/annotation/lyric references must not survive as orphans.
  const deletedNoteIds: string[] = []
  for (const p of score.parts) {
    const m = p.measures[measureIndex]
    if (m) for (const n of m.notes) deletedNoteIds.push(n.id)
  }

  const newParts = score.parts.map((p) => ({
    ...p,
    measures: p.measures.filter((_, i) => i !== measureIndex),
  }))

  const newMeasureProperties = score.measureProperties.filter((_, i) => i !== measureIndex)
  // Ensure last measure has final barline
  if (newMeasureProperties.length > 0) {
    const last = newMeasureProperties[newMeasureProperties.length - 1]
    if (last.barlineEnd !== "final") {
      newMeasureProperties[newMeasureProperties.length - 1] = { ...last, barlineEnd: "final" }
    }
  }

  const newMeasureCount = newMeasureProperties.length
  const newMeasureIdx = Math.min(measureIndex, newMeasureCount - 1)
  const part = newParts.find((p) => p.id === partId)
  const measure = part?.measures[newMeasureIdx]
  const noteIndex = Math.min(cursor.noteIndex, (measure?.notes.length ?? 1) - 1)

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
    measureProperties: newMeasureProperties,
    slurs: score.slurs.filter((s) => !deletedIdSet.has(s.startNoteId) && !deletedIdSet.has(s.endNoteId)),
    annotations: shiftAnnotationsForDelete(score, measureIndex, deletedIdSet),
    lineBreaks: shifted.lineBreaks,
    pageBreaks: shifted.pageBreaks,
    midBarBreaks: shifted.midBarBreaks,
    voltas: shifted.voltas,
    chords: shiftChordsForMeasureDelete(score.chords, measureIndex),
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

// ── Duplicate measure ────────────────────────────────────────────────────────
// Column-wise clone into insertAt = measureIndex + 1. keyChange / timeSignatureChange /
// partialLength are not copied, so duplicating a pickup gives a flagged full bar.

export function duplicateMeasure(score: Score, measureIndex: number): MutationResult {
  const insertAt = measureIndex + 1
  const totalAfter = measureCount(score)
  const sourceProperty = score.measureProperties[measureIndex]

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

    const duplicated: Measure = { notes: newNotesByPart.get(part.id) ?? [] }

    const newMeasures = [...part.measures]
    newMeasures.splice(insertAt, 0, duplicated)

    const idMap = idMapByPart.get(part.id) ?? {}
    const lyricLines = part.lyricLines.map((line) => {
      const syllables = { ...line.syllables }
      for (const [oldId, newId] of Object.entries(idMap)) {
        if (oldId in line.syllables) syllables[newId] = line.syllables[oldId]
      }
      return { ...line, syllables }
    })

    return { ...part, measures: newMeasures, lyricLines }
  })

  const newMeasureProperties = [...score.measureProperties]
  if (insertAt > 0 && insertAt <= newMeasureProperties.length) {
    const prev = newMeasureProperties[insertAt - 1]
    if (prev.barlineEnd === "final") newMeasureProperties[insertAt - 1] = { ...prev, barlineEnd: "normal" }
  }
  const duplicatedProperty: MeasureProperty = {
    ...createMeasureProperty(insertAt >= totalAfter ? "final" : sourceProperty?.barlineEnd ?? "normal"),
  }
  newMeasureProperties.splice(insertAt, 0, duplicatedProperty)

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
    // Span's end must also fall inside the duplicated measure — else drop it, don't dangle.
    let endNoteId: string | null = null
    if (a.endNoteId !== null) {
      const idMap = a.partId ? idMapByPart.get(a.partId) : undefined
      const remapped = idMap?.[a.endNoteId]
      if (!remapped) continue
      endNoteId = remapped
    }
    newAnnotations.push({ ...a, id: makeId(), measureIndex: insertAt, noteId, endNoteId })
  }

  const shifted = shiftMeasureIndicesForInsert(score, insertAt)
  const newCursor: CursorPosition = { partId: score.parts[0]?.id ?? "", measureIndex: insertAt, noteIndex: 0 }

  return {
    score: {
      ...score,
      parts: newParts,
      measureProperties: newMeasureProperties,
      lineBreaks: shifted.lineBreaks,
      pageBreaks: shifted.pageBreaks,
      midBarBreaks: shifted.midBarBreaks,
      annotations: [...shifted.annotations, ...newAnnotations],
      slurs: [...score.slurs, ...newSlurs],
      voltas: shifted.voltas,
      // Source chords are read before the shift, so their measureIndex is still the source's.
      chords: [...shifted.chords, ...copyChordsOfMeasure(score.chords, measureIndex, insertAt)],
    },
    newCursor,
  }
}

// ── Manual line break ────────────────────────────────────────────────────────
// An index in Score.lineBreaks means "this measure starts a new row." toggleLineBreak is the raw
// primitive over that stored index; the UI-facing "break after bar N" gesture maps to it via
// toggleLineBreakAfterMeasure (bar N → stored index N+1) so the two never diverge.

export function toggleLineBreak(score: Score, measureIndex: number): { score: Score } {
  if (measureIndex <= 0) return { score }
  const has = score.lineBreaks.includes(measureIndex)
  const lineBreaks = has
    ? score.lineBreaks.filter((i) => i !== measureIndex)
    : [...score.lineBreaks, measureIndex].sort((a, b) => a - b)
  return { score: { ...score, lineBreaks } }
}

// Block-aware: a collapsed multi-rest block can only break before its own start, never mid-group, so a
// target falling inside one redirects to the group's head. Null on the part's last measure.
export function resolveLineBreakAfterMeasureStoredIndex(score: Score, measureIndex: number): number | null {
  const lastIndex = measureCount(score) - 1
  if (measureIndex >= lastIndex) return null
  const naiveStored = measureIndex + 1
  const group = groupHeadAndSize(score, measureIndex) ?? groupHeadAndSize(score, naiveStored)
  return group ? group.headIndex : naiveStored
}

// UI-facing "break after bar N" toggle.
export function toggleLineBreakAfterMeasure(score: Score, measureIndex: number): { score: Score } {
  const stored = resolveLineBreakAfterMeasureStoredIndex(score, measureIndex)
  if (stored === null) return { score }
  return toggleLineBreak(score, stored)
}

// ── Manual page break ────────────────────────────────────────────────────────
// Independent from lineBreaks — a page break forces a row break on its own (row-packing
// unions both arrays), so this never writes to Score.lineBreaks.

export function togglePageBreak(score: Score, measureIndex: number): { score: Score } {
  if (measureIndex <= 0) return { score }
  const has = score.pageBreaks.includes(measureIndex)
  const pageBreaks = has
    ? score.pageBreaks.filter((i) => i !== measureIndex)
    : [...score.pageBreaks, measureIndex].sort((a, b) => a - b)
  return { score: { ...score, pageBreaks } }
}

// UI-facing "page break after bar N" toggle — same head-of-collapsed-block redirection as line breaks.
export function togglePageBreakAfterMeasure(score: Score, measureIndex: number): { score: Score } {
  const stored = resolveLineBreakAfterMeasureStoredIndex(score, measureIndex)
  if (stored === null) return { score }
  return togglePageBreak(score, stored)
}

// ── Barline End ───────────────────────────────────────────────
export function setBarlineEnd(score: Score, measureIndex: number, value: BarlineType): { score: Score } {
  const property = score.measureProperties[measureIndex]
  if (!property) return { score }
  const measureProperties = score.measureProperties.map((mp, i) =>
    i === measureIndex ? { ...mp, barlineEnd: value } : mp
  )
  return { score: { ...score, measureProperties } }
}

// ── Multi-rest collapse/expand ───────────────────────────────────────────────
// Measure-column scope: aligned barlines make per-part collapse geometrically impossible, so the
// precondition and collapsed/collapseGroupSize flags always apply uniformly across every part.

export type CollapseRejectReason = "not-all-rest" | "structural-event-in-range" | "invalid-range" | "rehearsal" | "chords"

// The rehearsal mark that blocked a collapse: its text and the bar number shown to the user.
export interface CollapseBlockingMark {
  value: string
  barNumber: number
}

// Shared by the Ctrl+Shift+M shortcut and the toolbar button so they can never diverge.
// "expand" wins when the cursor sits on a collapsed block; else the selection's range collapses.
export type CollapseAction =
  | { kind: "expand"; measureIndex: number }
  | { kind: "collapse"; startIndex: number; count: number }
  | { kind: "none" }

export function resolveCollapseAction(score: Score, editorState: EditorState): CollapseAction {
  const { cursorPosition, selection, selectionAnchor, activePart } = editorState
  if (cursorPosition && score.measureProperties[cursorPosition.measureIndex]?.collapsed) {
    return { kind: "expand", measureIndex: cursorPosition.measureIndex }
  }
  if (!selection || selection.length === 0) return { kind: "none" }
  const partId = selectionAnchor?.partId ?? cursorPosition?.partId ?? activePart
  const part = partId ? partById(score, partId) : undefined
  if (!part) return { kind: "none" }
  const selectionSet = new Set(selection)
  const measureIdxs = part.measures
    .map((m, i) => (m.notes.some((n) => selectionSet.has(n.id)) ? i : -1))
    .filter((i) => i >= 0)
  if (measureIdxs.length === 0) return { kind: "none" }
  const start = Math.min(...measureIdxs)
  const end = Math.max(...measureIdxs)
  return { kind: "collapse", startIndex: start, count: end - start + 1 }
}

export function collapseMeasures(
  score: Score,
  startIndex: number,
  count: number,
): { score: Score; rejected?: CollapseRejectReason; blockingMark?: CollapseBlockingMark } {
  if (count < 1) return { score, rejected: "invalid-range" }
  const endIndex = startIndex + count - 1

  for (let i = startIndex; i <= endIndex; i++) {
    const property = score.measureProperties[i]
    if (!property) return { score, rejected: "invalid-range" }
    // Key or meter change: allowed on the first measure only. Its label draws at the block's left edge.
    if (i > startIndex && (property.keyChange || property.timeSignatureChange)) {
      return { score, rejected: "structural-event-in-range" }
    }
    if (i < endIndex && property.barlineEnd !== "normal") return { score, rejected: "structural-event-in-range" }
    if (property.repeatStart || property.repeatEnd) return { score, rejected: "structural-event-in-range" }
    if (property.partialLength) return { score, rejected: "structural-event-in-range" }
  }
  for (const volta of score.voltas) {
    if (volta.startIndex <= endIndex && startIndex <= volta.endIndex) {
      return { score, rejected: "structural-event-in-range" }
    }
  }
  // A block can't be split, so a mid-bar break inside it would be lost.
  if (score.midBarBreaks.some((b) => b.measureIndex >= startIndex && b.measureIndex <= endIndex)) {
    return { score, rejected: "structural-event-in-range" }
  }

  for (const part of score.parts) {
    for (let i = startIndex; i <= endIndex; i++) {
      const measure = part.measures[i]
      if (!measure) return { score, rejected: "invalid-range" }
      const allRest = measure.notes.every((n) => n.voice !== 1 || n.type === "rest")
      if (!allRest) return { score, rejected: "not-all-rest" }
    }
  }

  // A rehearsal mark inside the range would be hidden by the block. On the first measure it is
  // allowed: the block's left edge is that measure's left edge.
  const blocking = score.annotations
    .filter((a) => a.type === "rehearsal" && a.measureIndex > startIndex && a.measureIndex <= endIndex)
    .sort((a, b) => a.measureIndex - b.measureIndex)[0]
  if (blocking) {
    return {
      score,
      rejected: "rehearsal",
      blockingMark: { value: blocking.value, barNumber: displayBarNumber(score, blocking.measureIndex) },
    }
  }
  // Tempo change: allowed only on the first measure's first note, or anchored to that measure.
  // It draws at the block's left edge. Anywhere else in the range, the block would hide it.
  const firstNoteIds = new Set(score.parts.map((part) => part.measures[startIndex]?.notes[0]?.id))
  const hiddenTempo = score.annotations.some((a) =>
    a.type === "tempoChange" &&
    a.measureIndex >= startIndex && a.measureIndex <= endIndex &&
    !(a.measureIndex === startIndex && (a.noteId === null || firstNoteIds.has(a.noteId)))
  )
  if (hiddenTempo) return { score, rejected: "structural-event-in-range" }

  // A collapsed block has no chord slots, so chords anywhere in the range would be hidden.
  if (score.chords.some((chord) => chord.measureIndex >= startIndex && chord.measureIndex <= endIndex)) {
    return { score, rejected: "chords" }
  }

  const measureProperties = score.measureProperties.map((mp, i) => {
    if (i < startIndex || i > endIndex) return mp
    return { ...mp, collapsed: true, collapseGroupSize: i === startIndex ? count : null }
  })

  return { score: { ...score, measureProperties } }
}

// startIndex may point at any measure inside the group — the group's own start is located by
// walking backward to the nearest measure carrying a non-null collapseGroupSize.
export function expandMeasures(score: Score, startIndex: number): { score: Score } {
  let groupStart = startIndex
  for (let i = startIndex; i >= 0; i--) {
    const mp = score.measureProperties[i]
    if (!mp?.collapsed) break
    groupStart = i
    if (mp.collapseGroupSize !== null) break
  }
  const groupSize = score.measureProperties[groupStart]?.collapseGroupSize ?? 1
  const endIndex = groupStart + groupSize - 1

  const measureProperties = score.measureProperties.map((mp, i) =>
    i >= groupStart && i <= endIndex ? { ...mp, collapsed: false, collapseGroupSize: null } : mp
  )

  return { score: { ...score, measureProperties } }
}
