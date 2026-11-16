import type { Score, PartShownLookup } from "../types"
import { MAX_DIVISI_LINES } from "../constants"
import { partById, noteAtCursor, voiceLineCount, measureCount } from "../accessors/access"
import { chordSlotTicks, soundingNoteAt, type ChordPosition } from "../accessors/chords"
import type { CursorPosition } from "../../store/useEditorStore"

// Only the group's head measure carries collapseGroupSize; interior measures just carry collapsed:true.
export function groupHeadAndSize(score: Score, measureIndex: number): { headIndex: number; size: number } | null {
  const mp = score.measureProperties[measureIndex]
  if (!mp?.collapsed) return null
  if (mp.collapseGroupSize !== null) return { headIndex: measureIndex, size: mp.collapseGroupSize }
  for (let i = measureIndex - 1; i >= 0; i--) {
    const smp = score.measureProperties[i]
    if (!smp.collapsed) break
    if (smp.collapseGroupSize !== null) return { headIndex: i, size: smp.collapseGroupSize }
  }
  return null
}

// Pulls a wanted voice line into range for the note under `pos`. `allowEmpty` lets it land on
// the next free line (count + 1, max MAX_VOICE_LINES) — used by explicit line picks; cursor
// moves pass false so the line only survives where it already exists. Rests, dots and a missing
// note give 1.
export function clampVoiceLine(score: Score, pos: CursorPosition | null, wanted: number, allowEmpty: boolean): 1 | 2 | 3 {
  const note = pos ? noteAtCursor(score, pos) : undefined
  if (!note || note.type !== "note") return 1
  const count = voiceLineCount(note)
  const max = allowEmpty ? Math.min(count + 1, MAX_DIVISI_LINES) : count
  return Math.max(1, Math.min(Math.round(wanted), max)) as 1 | 2 | 3
}

// ── Hidden-row skipping (Part.hideWhenEmpty) ─────────────────────────────────
// Primitives below take an optional trailing `lookup` (is this part drawn here?). Omitted = all shown.

// Nearest measure from fromIndex (inclusive) in travel direction where partId is shown; null if none.
export function nextShownMeasure(
  score: Score,
  partId: string,
  fromIndex: number,
  direction: "forward" | "backward",
  lookup: PartShownLookup,
): number | null {
  const measureTotal = partById(score, partId)?.measures.length ?? 0
  let index = fromIndex
  while (index >= 0 && index < measureTotal) {
    const group = groupHeadAndSize(score, index)
    const headIndex = group ? group.headIndex : index
    if (lookup(partId, headIndex)) return headIndex
    index = direction === "forward"
      ? (group ? group.headIndex + group.size : index + 1)
      : (group ? group.headIndex - 1 : index - 1)
  }
  return null
}

// Resolves a landing cursor against the lookup: returns it unchanged when its measure is
// shown, else the first (forward) or last (backward) position of the nearest shown measure,
// or null when none exists. `landing` picks the note when the measure is not a collapsed block.
function skipHiddenMeasures(
  score: Score,
  position: CursorPosition,
  direction: "forward" | "backward",
  landing: "first" | "last",
  lookup: PartShownLookup | undefined,
): CursorPosition | null {
  if (!lookup || lookup(position.partId, position.measureIndex)) return position
  const target = nextShownMeasure(score, position.partId, position.measureIndex, direction, lookup)
  if (target === null) return null
  const measure = partById(score, position.partId)?.measures[target]
  const noteIndex = landing === "last" && !score.measureProperties[target]?.collapsed
    ? Math.max(0, (measure?.notes.length ?? 1) - 1)
    : 0
  return { partId: position.partId, measureIndex: target, noteIndex }
}

// ── moveCursor ───────────────────────────────────────────────────────────────

export function moveCursor(
  score: Score,
  cursor: CursorPosition,
  direction: "left" | "right" | "up" | "down",
  isPartShownAt?: PartShownLookup,
): CursorPosition {
  if (direction === "left" || direction === "right") {
    const stepped = moveCursorHorizontal(score, cursor, direction)
    if (stepped === cursor) return cursor
    const resolved = skipHiddenMeasures(
      score, stepped, direction === "right" ? "forward" : "backward", direction === "right" ? "first" : "last", isPartShownAt,
    )
    return resolved ?? cursor
  }
  return moveCursorVertical(score, cursor, direction, isPartShownAt)
}

function moveCursorHorizontal(
  score: Score,
  cursor: CursorPosition,
  direction: "left" | "right",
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
      if (score.measureProperties[measureIndex]?.collapsed) {
        const group = groupHeadAndSize(score, measureIndex)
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
      if (score.measureProperties[measureIndex]?.collapsed) {
        const group = groupHeadAndSize(score, measureIndex)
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
        const prevGroup = groupHeadAndSize(score, measureIndex - 1)
        if (prevGroup) return { partId, measureIndex: prevGroup.headIndex, noteIndex: 0 }
        const prevMeasure = part.measures[measureIndex - 1]
        return { partId, measureIndex: measureIndex - 1, noteIndex: Math.max(0, prevMeasure.notes.length - 1) }
      }
      return cursor  // clamp at start
    }
  }

  return cursor
}

function moveCursorVertical(
  score: Score,
  cursor: CursorPosition,
  direction: "up" | "down",
  isPartShownAt?: PartShownLookup,
): CursorPosition {
  const { partId, measureIndex, noteIndex } = cursor
  const visibleParts = score.parts.filter((p) => p.visible)
  const currentIdx = visibleParts.findIndex((p) => p.id === partId)
  if (currentIdx < 0) return cursor
  const step = direction === "up" ? -1 : 1
  let targetIdx = currentIdx + step
  // Skip parts hidden in this measure's row — the cursor never moves onto a part with no band.
  while (isPartShownAt && targetIdx >= 0 && targetIdx < visibleParts.length && !isPartShownAt(visibleParts[targetIdx].id, measureIndex)) {
    targetIdx += step
  }
  if (targetIdx < 0 || targetIdx >= visibleParts.length) return cursor
  const targetPart = visibleParts[targetIdx]
  const targetMeasure = targetPart.measures[measureIndex]
  if (!targetMeasure) return cursor
  const clampedNoteIdx = Math.min(noteIndex, targetMeasure.notes.length - 1)
  return { partId: targetPart.id, measureIndex, noteIndex: Math.max(0, clampedNoteIdx) }
}

export function moveToNextMeasure(score: Score, cursor: CursorPosition, isPartShownAt?: PartShownLookup): CursorPosition {
  const { partId, measureIndex } = cursor
  const part = partById(score, partId)
  if (!part) return cursor
  let nextMeasureIdx = measureIndex + 1
  if (score.measureProperties[measureIndex]?.collapsed) {
    const group = groupHeadAndSize(score, measureIndex)
    if (group) nextMeasureIdx = group.headIndex + group.size
  }
  if (nextMeasureIdx >= part.measures.length) return cursor
  return skipHiddenMeasures(score, { partId, measureIndex: nextMeasureIdx, noteIndex: 0 }, "forward", "first", isPartShownAt) ?? cursor
}

export function moveToPrevMeasure(score: Score, cursor: CursorPosition, isPartShownAt?: PartShownLookup): CursorPosition {
  const { partId, measureIndex } = cursor
  if (measureIndex <= 0) return cursor
  const part = partById(score, partId)
  if (part && score.measureProperties[measureIndex - 1]?.collapsed) {
    const group = groupHeadAndSize(score, measureIndex - 1)
    return skipHiddenMeasures(score, { partId, measureIndex: group?.headIndex ?? measureIndex - 1, noteIndex: 0 }, "backward", "first", isPartShownAt) ?? cursor
  }
  return skipHiddenMeasures(score, { partId, measureIndex: measureIndex - 1, noteIndex: 0 }, "backward", "first", isPartShownAt) ?? cursor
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
  isPartShownAt?: PartShownLookup,
): { pos: CursorPosition; newIdx: number } | null {
  const idx = seq.indexOf(currentId)
  if (idx < 0) return null
  let newIdx = direction === "next"
    ? Math.min(idx + 1, seq.length - 1)
    : Math.max(idx - 1, 0)
  if (newIdx === idx) return null
  if (isPartShownAt) {
    // Walk past notes whose measure is hidden in its row; stay put if nothing shown remains.
    const measureOfNote = new Map<string, number>()
    partById(score, partId)?.measures.forEach((measure, measureIndex) => {
      for (const note of measure.notes) measureOfNote.set(note.id, measureIndex)
    })
    const stepDelta = direction === "next" ? 1 : -1
    while (newIdx >= 0 && newIdx < seq.length && !isPartShownAt(partId, measureOfNote.get(seq[newIdx]) ?? 0)) {
      newIdx += stepDelta
    }
    if (newIdx < 0 || newIdx >= seq.length) return null
  }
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
  isPartShownAt?: PartShownLookup,
): CursorPosition {
  const curNote = noteAtCursor(score, cursor)
  if (!curNote) return cursor
  const seq = resolveNoteSequence(score, cursor.partId, curNote.voice)
  const step = stepInSequence(score, cursor.partId, seq, curNote.id, direction, isPartShownAt)
  return step?.pos ?? cursor
}

export const annotationCursorStep = cursorSlotStep
export const lyricCursorStep = cursorSlotStep

// ── Chord Mode navigation (v3.8) ──────────────────────────────────────────────
// The chord cursor walks chord slots (chordSlotTicks), not one part's notes. Slots are ordered by
// measure, then tick. A collapsed block has no slots, so every walk below skips it.

// One slot forward or back, crossing measures. Returns `position` itself at either end of the score.
// Compares ticks instead of looking the position up, so it still works when the current
// position has just stopped being a slot (its orphaned chord was cleared).
export function chordSlotStep(score: Score, position: ChordPosition, direction: "next" | "prev"): ChordPosition {
  const here = chordSlotTicks(score, position.measureIndex)
  if (direction === "next") {
    const later = here.find((tick) => tick > position.tickOffset)
    if (later !== undefined) return { measureIndex: position.measureIndex, tickOffset: later }
    for (let measureIndex = position.measureIndex + 1; measureIndex < measureCount(score); measureIndex++) {
      const slots = chordSlotTicks(score, measureIndex)
      if (slots.length > 0) return { measureIndex, tickOffset: slots[0] }
    }
    return position
  }
  const earlier = here.filter((tick) => tick < position.tickOffset)
  if (earlier.length > 0) return { measureIndex: position.measureIndex, tickOffset: earlier[earlier.length - 1] }
  for (let measureIndex = position.measureIndex - 1; measureIndex >= 0; measureIndex--) {
    const slots = chordSlotTicks(score, measureIndex)
    if (slots.length > 0) return { measureIndex, tickOffset: slots[slots.length - 1] }
  }
  return position
}

// The slot to put the chord cursor on for a wanted position: that slot when it is one, else the
// last slot before it in the measure, else the nearest slot after it, else the nearest before.
// null only when the score has no slot at all (every measure collapsed).
export function nearestChordSlot(score: Score, wanted: ChordPosition): ChordPosition | null {
  const here = chordSlotTicks(score, wanted.measureIndex)
  const atOrBefore = here.filter((tick) => tick <= wanted.tickOffset)
  if (atOrBefore.length > 0) return { measureIndex: wanted.measureIndex, tickOffset: atOrBefore[atOrBefore.length - 1] }
  if (here.length > 0) return { measureIndex: wanted.measureIndex, tickOffset: here[0] }
  const forward = chordSlotStep(score, wanted, "next")
  if (forward !== wanted) return forward
  const backward = chordSlotStep(score, wanted, "prev")
  return backward !== wanted ? backward : null
}

// Where the note cursor sits while the chord cursor is on `position`: the part's note sounding
// at that tick. So leaving Chord Mode needs no extra cursor move.
export function chordCursorNotePosition(score: Score, partId: string, position: ChordPosition): CursorPosition {
  const noteIndex = soundingNoteAt(score, partId, position.measureIndex, position.tickOffset) ?? 0
  return { partId, measureIndex: position.measureIndex, noteIndex }
}
