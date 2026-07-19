import type { Score, Note, Duration, Accidental, ArticulationMark } from "../types"
import { DEFAULT_DIVISION, MAX_OCTAVE } from "../constants"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { noteTicks, durationTicks } from "../accessors/ticks"
import { makeRest, makeDot, greedyFill } from "../accessors/note-factory"
import { locateTupletGroupRange, tupletPosition } from "./tuplets"
import type { CursorPosition } from "../../store/useEditorStore"
import { clamp } from "@/lib/utils"

// ── Greedy fills ──────────────────────────────────────────────────────────────
// All three fills share the greedyFill engine in ./note-factory (quarter→…→32nd
// ladder; "whole"/"half" are invalid outside tuplets per model invariant).

// Rest Notes filling exactly `ticks` ticks.
function greedyRestFill(ticks: number): Note[] {
  return greedyFill(ticks, (duration) => makeRest(duration))
}

// Dot (sustain-marker) Notes filling exactly `ticks` ticks. Used when a note
// overflows a beat/bar boundary — the overflow becomes dots.
function greedyDotFill(ticks: number): Note[] {
  return greedyFill(ticks, (duration) => makeDot(duration))
}

// Decompose `ticks` into: first note = pitchNote with adjusted duration,
// subsequent = dot notes. Fills the current-beat portion of a beat-crossing insert.
function buildPitchAndDots(ticks: number, pitchNote: Note): Note[] {
  return greedyFill(ticks, (duration, index) =>
    index === 0
      ? { ...pitchNote, id: makeId(), duration }
      : makeDot(duration, pitchNote.voice)
  )
}

// When an insertion crosses a beat boundary, split insertSeq so that:
//   • The portion fitting in the current beat becomes pitch-note(s) + dot(s).
//   • The overflow into the next beat(s)/bar(s) becomes dot note(s).
// This keeps notes beat-aligned per not angka notation conventions.
//
// TODO (cross-bar tie improvement): when the crossing is a bar boundary (not merely a
// beat boundary), set tied=true on the last note of the current bar and render the
// overflow bar's first note with the same pitch explicitly (rather than a plain dot),
// so the score shows a proper tie arc across the barline.
function handleBeatCrossing(score: Score, cursor: CursorPosition, insertSeq: Note[]): Note[] {
  const { partId, measureIndex, noteIndex } = cursor
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return insertSeq
  const measure = part.measures[measureIndex]
  if (!measure) return insertSeq

  const cursorOffset = measure.notes.slice(0, noteIndex).reduce((s, n) => s + noteTicks(n), 0)
  const beatSize = (4 * DEFAULT_DIVISION) / score.timeSignature.denominator
  const ticksWithinBeat = cursorOffset % beatSize
  const remainingInBeat = ticksWithinBeat === 0 ? beatSize : beatSize - ticksWithinBeat

  const insertTicks = insertSeq.reduce((s, n) => s + noteTicks(n), 0)
  if (insertTicks <= remainingInBeat) return insertSeq

  const pitchNote = insertSeq.find((n) => n.type === "note") ?? insertSeq[0]
  return [
    ...buildPitchAndDots(remainingInBeat, pitchNote),
    ...greedyDotFill(insertTicks - remainingInBeat),
  ]
}

// ── insertNoteAtCursor ───────────────────────────────────────────────────────
// §3.4.1 Cases 1, 2, 3 + cross-measure (task 2.2, 2.3)

// Accidental/articulations are deliberately absent: entered notes are always plain (D5) —
// there is no pre-armed entry state, accidentals/articulations only ever apply to an
// existing note (toolbar/shortcuts/panel, in either mode).
export interface InsertNoteOptions {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  duration: Duration
  octave: number
}

export interface MutationResult {
  score: Score
  newCursor: CursorPosition
}

export interface ValidationWarning {
  type: "over-wide" | "tuplet-split" | "dot-split" | "tuplet-overflow"
  message: string
}

export interface InsertResult {
  score: Score
  newCursor: CursorPosition
  warning?: ValidationWarning
  // IDs of the original target-side notes that were replaced/consumed by this placement.
  // Populated by placeSequence; used by pasteAtCursor to detach stale slur/annotation/lyric
  // references before attaching the payload's own ones.
  consumedNoteIds?: string[]
}

// Expand Whole/Half pitch into [note q, dot q, ...] sequence
function expandPitch(opts: InsertNoteOptions): Note[] {
  const { degree, octave } = opts
  const baseNote: Note = {
    id: makeId(),
    type: "note",
    degree,
    octave,
    accidental: null,
    duration: "quarter",
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }

  if (opts.duration === "whole") {
    // [note q, dot q, dot q, dot q]
    return [baseNote, makeDot("quarter"), makeDot("quarter"), makeDot("quarter")]
  } else {
    // half: [note q, dot q]
    return [baseNote, makeDot("quarter")]
  }
}

// Expand Whole/Half rest into quarter rests
function expandRest(duration: "whole" | "half"): Note[] {
  const count = duration === "whole" ? 4 : 2
  return Array.from({ length: count }, () => makeRest("quarter"))
}

// Direct single-slot replace, preserving the existing note's `duration`/`tuplet`/`voice`
// (only pitch/rest identity and a fresh id change). This is select mode's pitch-replace
// primitive (§3.4.1/§7.1): the cursor stays put — editing, not entering — which makes
// pitch replace tuplet-safe for free (duration/tuplet/voice are spread from the existing
// note, never resized).
export function replaceInPlaceAtCursor(
  score: Score,
  cursor: CursorPosition,
  build: (existing: Note) => Note,
): InsertResult {
  const { partId, measureIndex, noteIndex } = cursor
  const newParts = score.parts.map((p) =>
    p.id !== partId ? p : {
      ...p,
      measures: p.measures.map((m, i) =>
        i !== measureIndex ? m : {
          ...m,
          notes: m.notes.map((n, ni) => (ni !== noteIndex ? n : build(n))),
        }
      ),
    }
  )
  return { score: { ...score, parts: newParts }, newCursor: cursor }
}

// An existing tuplet group is treated like its own bounded "mini measure": insertSeq
// (already built as plain, tuplet:null content) is consumed/spliced within the group's
// own note range using WRITTEN ticks (durationTicks, not the tuplet-compressed
// noteTicks) as the budget — exactly mirroring how placeSequence treats a real measure,
// just scoped to [startIdx, endIdx] with no cross-boundary auto-append. This is what
// lets a single member split into several (e.g. typing a sixteenth onto one member of a
// 3-eighth-note triplet produces two sixteenths there, other members untouched) while
// keeping the group's total written-tick sum — and therefore its overall real-time
// span — unchanged. Every resulting member (old and new) is re-stamped with the group's
// ratio and a freshly computed start/middle/end position. Rejects ("tuplet-overflow")
// if insertSeq needs more written ticks than remain from the cursor to the group's end
// — the group's real-time span is fixed, so it can never grow to make room.
function insertIntoTupletGroup(
  score: Score,
  cursor: CursorPosition,
  group: { startIdx: number; endIdx: number; ratio: { actual: number; normal: number } },
  insertSeq: Note[],
): InsertResult {
  const { partId, measureIndex, noteIndex } = cursor
  const part = score.parts.find((p) => p.id === partId)!
  const measure = part.measures[measureIndex]
  const { startIdx, endIdx, ratio } = group
  const groupNotes = measure.notes.slice(startIdx, endIdx + 1)

  const insertTicks = insertSeq.reduce((sum, n) => sum + durationTicks(n.duration), 0)
  const localCursorIdx = noteIndex - startIdx

  let consumed = 0
  let j = localCursorIdx
  while (j < groupNotes.length && consumed < insertTicks) {
    consumed += durationTicks(groupNotes[j].duration)
    j++
  }
  if (consumed < insertTicks) {
    return {
      score,
      newCursor: cursor,
      warning: { type: "tuplet-overflow", message: "Not enough room left in this tuplet for this entry." },
    }
  }

  const remainderTicks = consumed - insertTicks
  const remainder = remainderTicks > 0 ? greedyRestFill(remainderTicks) : []

  const before = groupNotes.slice(0, localCursorIdx)
  const after = groupNotes.slice(j)
  const rebuilt = [...before, ...insertSeq, ...remainder, ...after]
  const newGroup = rebuilt.map((n, i) => ({ ...n, tuplet: { position: tupletPosition(i, rebuilt.length), ratio } }))

  const notes = [...measure.notes]
  notes.splice(startIdx, endIdx - startIdx + 1, ...newGroup)
  const measures = [...part.measures]
  measures[measureIndex] = { ...measure, notes }
  const parts = score.parts.map((p) => (p.id === partId ? { ...p, measures } : p))

  return {
    score: { ...score, parts },
    newCursor: { partId, measureIndex, noteIndex: startIdx + before.length + insertSeq.length },
  }
}

export function insertNoteAtCursor(
  score: Score,
  cursor: CursorPosition,
  opts: InsertNoteOptions,
): InsertResult {
  const part = score.parts.find((p) => p.id === cursor.partId)
  const measure = part?.measures[cursor.measureIndex]
  const existing = measure?.notes[cursor.noteIndex]
  if (existing?.tuplet && measure) {
    const group = locateTupletGroupRange(measure, cursor.noteIndex)!
    const pitchSeq: Note[] = opts.duration === "whole" || opts.duration === "half"
      ? expandPitch(opts)
      : [{
          id: makeId(),
          type: "note",
          degree: opts.degree,
          octave: opts.octave,
          accidental: null,
          duration: opts.duration,
          voice: 1,
          tuplet: null,
          tied: false,
          articulations: [],
        }]
    return insertIntoTupletGroup(score, cursor, group, pitchSeq)
  }

  const { duration } = opts
  const isWhole = duration === "whole"
  const isHalf = duration === "half"

  // Build the sequence to insert
  let insertSeq: Note[]
  if (isWhole || isHalf) {
    insertSeq = expandPitch(opts)
  } else {
    insertSeq = [{
      id: makeId(),
      type: "note",
      degree: opts.degree,
      octave: opts.octave,
      accidental: null,
      duration,
      voice: 1,
      tuplet: null,
      tied: false,
      articulations: [],
    }]
  }

  return placeSequence(score, cursor, handleBeatCrossing(score, cursor, insertSeq))
}

export function insertRestAtCursor(
  score: Score,
  cursor: CursorPosition,
  duration: Duration,
): InsertResult {
  const part = score.parts.find((p) => p.id === cursor.partId)
  const measure = part?.measures[cursor.measureIndex]
  const existing = measure?.notes[cursor.noteIndex]
  if (existing?.tuplet && measure) {
    const group = locateTupletGroupRange(measure, cursor.noteIndex)!
    const restSeq: Note[] = duration === "whole" || duration === "half" ? expandRest(duration) : [makeRest(duration)]
    return insertIntoTupletGroup(score, cursor, group, restSeq)
  }

  const isWhole = duration === "whole"
  const isHalf = duration === "half"

  let insertSeq: Note[]
  if (isWhole || isHalf) {
    insertSeq = expandRest(duration)
  } else {
    insertSeq = [makeRest(duration)]
  }

  return placeSequence(score, cursor, insertSeq)
}

// ── replaceDurationAtCursor (select-mode duration re-place, §3.4.1/§7.1) ──────────
// Shift+1–6 in select mode: re-places the cursor note/rest at a new duration using the
// same tick-consume/rest-fill resolution as insert (D2), but seeded from the existing
// slot's own identity (degree/octave/accidental/articulations/tied survive; a rest stays
// a rest) instead of the toolbar's entry defaults. The cursor is never advanced — only
// clamped if the measure's note count shrank underneath it.

// Build the duration re-place insertion sequence, seeded from the existing note's own
// pitch/rest identity. Mirrors insertNoteAtCursor/insertRestAtCursor's whole/half
// quarter-plus-dots expansion, but keeps the existing note's tied/articulations state
// (a fresh insert always starts plain; a re-place should not clobber it). The FIRST note
// of the returned sequence keeps the existing note's own `id` (not regenerated) — this is
// an in-place edit, and lyrics/annotations/slurs are keyed by noteId, so keeping the id
// keeps them attached to the slot instead of orphaning them.
function buildReplaceSeq(existing: Note, duration: Duration): Note[] {
  const voice = existing.voice
  let seq: Note[]
  if (existing.type === "rest") {
    seq = duration === "whole" || duration === "half" ? expandRest(duration) : [makeRest(duration, voice)]
  } else {
    const baseNote: Note = {
      id: makeId(),
      type: existing.type,
      degree: existing.degree,
      octave: existing.octave,
      accidental: existing.accidental,
      duration: "quarter",
      voice,
      tuplet: null,
      tied: existing.tied,
      articulations: existing.articulations,
    }
    if (duration === "whole") {
      seq = [baseNote, makeDot("quarter", voice), makeDot("quarter", voice), makeDot("quarter", voice)]
    } else if (duration === "half") {
      seq = [baseNote, makeDot("quarter", voice)]
    } else {
      seq = [{ ...baseNote, duration }]
    }
  }
  seq[0] = { ...seq[0], id: existing.id }
  return seq
}

export function replaceDurationAtCursor(
  score: Score,
  cursor: CursorPosition,
  duration: Duration,
): InsertResult {
  const part = score.parts.find((p) => p.id === cursor.partId)
  const measure = part?.measures[cursor.measureIndex]
  const existing = measure?.notes[cursor.noteIndex]
  if (!existing || !measure) return { score, newCursor: cursor }

  const replaceSeq = buildReplaceSeq(existing, duration)

  if (existing.tuplet) {
    const group = locateTupletGroupRange(measure, cursor.noteIndex)!
    const result = insertIntoTupletGroup(score, cursor, group, replaceSeq)
    return { ...result, newCursor: cursor }
  }

  const result = placeSequence(score, cursor, handleBeatCrossing(score, cursor, replaceSeq))
  if (result.warning) return { ...result, newCursor: cursor }

  // Clamp — the measure's note count may have shrunk (lengthening consumed neighbors).
  const newPart = result.score.parts.find((p) => p.id === cursor.partId)
  const newMeasure = newPart?.measures[cursor.measureIndex]
  const clampedNoteIndex = newMeasure
    ? Math.min(cursor.noteIndex, Math.max(0, newMeasure.notes.length - 1))
    : cursor.noteIndex
  return { ...result, newCursor: { ...cursor, noteIndex: clampedNoteIndex } }
}

// ── placeSequence phases ──────────────────────────────────────────────────────

interface ConsumeEntry {
  partIdx: number
  measureIdx: number
  noteIdx: number
  ticks: number
}

// Phase 1: walk forward from the cursor collecting consumable notes until insertTicks
// is covered, auto-appending a fresh measure to EVERY part when the score runs out.
// Mutates the copy-on-write parts (auto-append + final-barline handoff on the previous
// last measure) via partForWrite. The loop always terminates: insertTicks is finite and
// each auto-append iteration adds one more measure's worth of capacity.
function buildConsumeChain(
  newParts: Score["parts"],
  partForWrite: (i: number) => Score["parts"][number],
  partIdx: number,
  cursor: CursorPosition,
  insertTicks: number,
  timeSignature: Score["timeSignature"],
): { consumeChain: ConsumeEntry[]; availTicks: number } {
  let availTicks = 0
  const consumeChain: ConsumeEntry[] = []

  const firstPart = newParts[partIdx]
  let mIdx = cursor.measureIndex
  let nIdx = cursor.noteIndex

  outer: while (true) {
    if (mIdx >= firstPart.measures.length) {
      // Auto-append a new measure to all parts
      const prevLast = firstPart.measures.length - 1
      if (prevLast >= 0) {
        const prevBarline = firstPart.measures[prevLast].barlineEnd
        firstPart.measures[prevLast] = { ...firstPart.measures[prevLast], barlineEnd: prevBarline === "final" ? "normal" : prevBarline }
      }
      for (let pi = 0; pi < newParts.length; pi++) {
        const part = partForWrite(pi)
        part.measures.push(createMeasure(part.measures.length, timeSignature, "final"))
      }
      nIdx = 0
    }

    const measure = firstPart.measures[mIdx]
    if (!measure) break

    while (nIdx < measure.notes.length) {
      const t = noteTicks(measure.notes[nIdx])
      consumeChain.push({ partIdx, measureIdx: mIdx, noteIdx: nIdx, ticks: t })
      availTicks += t
      if (availTicks >= insertTicks) break outer
      nIdx++
    }

    mIdx++
    nIdx = 0
  }

  return { consumeChain, availTicks }
}

// Phase 2: number of leading chain entries needed to cover exactly insertTicks.
function trimChain(consumeChain: ConsumeEntry[], insertTicks: number): number {
  let consumed = 0
  let consumeEnd = 0
  for (let i = 0; i < consumeChain.length; i++) {
    consumed += consumeChain[i].ticks
    consumeEnd = i + 1
    if (consumed >= insertTicks) break
  }
  return consumeEnd
}

// Phase 3: splice insertSeq into the consumed measures. Each measure receives the
// insertSeq notes whose ticks fit within its consumed budget, plus a remainder-rest
// fill for leftover ticks. Because insertSeq notes are quarter-or-shorter and
// measures are quarter-aligned, note boundaries always align with measure boundaries.
// Mutates newParts in place.
function distributeSequence(
  newParts: Score["parts"],
  partIdx: number,
  cursor: CursorPosition,
  insertSeq: Note[],
  insertTicks: number,
  consumeChain: ConsumeEntry[],
  consumeEnd: number,
): { newCursorMeasureIdx: number; newCursorNoteIdx: number; seqNoteMeasureIdx: Map<string, number> } {
  const { measureIndex, noteIndex } = cursor

  // Group consumed entries by measure (indices are already sorted ascending)
  const byMeasure = new Map<number, number[]>()
  for (let i = 0; i < consumeEnd; i++) {
    const { measureIdx, noteIdx } = consumeChain[i]
    if (!byMeasure.has(measureIdx)) byMeasure.set(measureIdx, [])
    byMeasure.get(measureIdx)!.push(noteIdx)
  }

  const sortedMeasureIdxs = Array.from(byMeasure.keys()).sort((a, b) => a - b)
  const lastMi = sortedMeasureIdxs[sortedMeasureIdxs.length - 1]

  let seqCursor = 0
  let seqTicksPlaced = 0
  let newCursorMeasureIdx = measureIndex
  let newCursorNoteIdx = noteIndex
  const seqNoteMeasureIdx = new Map<string, number>()

  for (const mi of sortedMeasureIdxs) {
    const noteIndices = byMeasure.get(mi)!
    const part = newParts[partIdx]
    const origNotes = part.measures[mi].notes

    const measConsumedTicks = noteIndices.reduce((sum, ni) => sum + noteTicks(origNotes[ni]), 0)
    const budget = Math.min(measConsumedTicks, insertTicks - seqTicksPlaced)

    const seqNotesForMeasure: Note[] = []
    let seqTicksThisMeasure = 0
    while (seqCursor < insertSeq.length && seqTicksThisMeasure < budget) {
      const n = insertSeq[seqCursor]
      seqNotesForMeasure.push(n)
      seqTicksThisMeasure += noteTicks(n)
      seqCursor++
    }
    seqTicksPlaced += seqTicksThisMeasure
    for (const n of seqNotesForMeasure) seqNoteMeasureIdx.set(n.id, mi)

    const remainderForMeasure = greedyRestFill(measConsumedTicks - seqTicksThisMeasure)

    const measNotes = [...origNotes]
    const firstIdx = mi === measureIndex ? noteIndices[0] : 0
    measNotes.splice(firstIdx, noteIndices.length, ...seqNotesForMeasure, ...remainderForMeasure)
    part.measures[mi] = { ...part.measures[mi], notes: measNotes }

    if (mi === lastMi) {
      const nextIdx = firstIdx + seqNotesForMeasure.length
      if (nextIdx < measNotes.length) {
        newCursorMeasureIdx = mi
        newCursorNoteIdx = nextIdx
      } else if (mi + 1 < part.measures.length) {
        newCursorMeasureIdx = mi + 1
        newCursorNoteIdx = 0
      } else {
        newCursorMeasureIdx = mi
        newCursorNoteIdx = Math.max(0, measNotes.length - 1)
      }
    }
  }

  return { newCursorMeasureIdx, newCursorNoteIdx, seqNoteMeasureIdx }
}

// Phase 4: validate the distribution. Returns a warning (and the caller rejects,
// returning the original unmutated score) when:
//   • a "dot" note (sustain continuation, not an independent pitch) would land in a
//     different measure than its head note — a dot is meaningless without its head; or
//   • a tuplet group would be split across a measure boundary — the entry engine can
//     only place a tuplet group atomically.
// Regular note/dot entry never crosses a measure boundary with these shapes, so both
// checks only bite multi-measure paste content.
function validateDotAndTupletPlacement(
  insertSeq: Note[],
  seqNoteMeasureIdx: Map<string, number>,
): ValidationWarning | null {
  let headMi: number | undefined
  for (const n of insertSeq) {
    const mi = seqNoteMeasureIdx.get(n.id)
    if (n.type === "dot") {
      if (headMi !== undefined && mi !== headMi) {
        return { type: "dot-split", message: "Paste rejected: a note's sustain dot cannot be split across a measure boundary here." }
      }
    } else {
      headMi = mi
    }
  }

  for (let i = 0; i < insertSeq.length; i++) {
    const n = insertSeq[i]
    if (n.tuplet && n.tuplet.position === "start") {
      const groupMi = seqNoteMeasureIdx.get(n.id)
      let j = i
      while (j < insertSeq.length - 1 && insertSeq[j].tuplet && insertSeq[j].tuplet!.position !== "end") j++
      for (let k = i; k <= j; k++) {
        if (seqNoteMeasureIdx.get(insertSeq[k].id) !== groupMi) {
          return { type: "tuplet-split", message: "Paste rejected: a tuplet group cannot be split across a measure boundary here." }
        }
      }
    }
  }

  return null
}

// Core placement engine — handles the §3.4.1 Replace-with-Remainder-Fill model.
// insertSeq must use only quarter-or-shorter durations (whole/half already expanded).
// Any note type at cursor position and beyond is consumable (not just rests).
// insertSeq is distributed across measures when the sequence overflows the current measure.
export function placeSequence(
  score: Score,
  cursor: CursorPosition,
  insertSeq: Note[],
): InsertResult {
  const insertTicks = insertSeq.reduce((sum, n) => sum + noteTicks(n), 0)

  // Copy-on-write: start from a shallow parts-array copy and clone a part (with a
  // copied measures array) only when it is actually written. Untouched parts and
  // measures keep reference identity, so renderer memos and zundo snapshots see
  // minimal churn. Measure objects themselves are replaced (never mutated) at their
  // write sites in distributeSequence / buildConsumeChain.
  const newParts = score.parts.slice()
  const clonedParts = new Set<number>()
  const partForWrite = (i: number): Score["parts"][number] => {
    if (!clonedParts.has(i)) {
      newParts[i] = { ...newParts[i], measures: [...newParts[i].measures] }
      clonedParts.add(i)
    }
    return newParts[i]
  }

  const { partId } = cursor
  const partIdx = newParts.findIndex((p) => p.id === partId)
  if (partIdx < 0) return { score, newCursor: cursor }
  partForWrite(partIdx)  // the cursor part is always written

  const { consumeChain, availTicks } = buildConsumeChain(newParts, partForWrite, partIdx, cursor, insertTicks, score.timeSignature)

  if (availTicks < insertTicks) {
    return {
      score,
      newCursor: cursor,
      warning: { type: "over-wide", message: "Not enough space to place entry." },
    }
  }

  const consumeEnd = trimChain(consumeChain, insertTicks)

  // Capture the original target-side note IDs about to be replaced, before any splicing —
  // paste uses this to detach stale slur/annotation/lyric references (see InsertResult).
  const consumedNoteIds: string[] = []
  for (let i = 0; i < consumeEnd; i++) {
    const { measureIdx, noteIdx } = consumeChain[i]
    consumedNoteIds.push(newParts[partIdx].measures[measureIdx].notes[noteIdx].id)
  }

  const { newCursorMeasureIdx, newCursorNoteIdx, seqNoteMeasureIdx } =
    distributeSequence(newParts, partIdx, cursor, insertSeq, insertTicks, consumeChain, consumeEnd)

  const warning = validateDotAndTupletPlacement(insertSeq, seqNoteMeasureIdx)
  if (warning) return { score, newCursor: cursor, warning }

  // Repair Measure.index only where it actually diverges from the array position
  // (placeSequence never reorders measures; auto-appended ones are created with the
  // right index already). Identity-preserving so untouched measures stay shared.
  for (let pi = 0; pi < newParts.length; pi++) {
    if (newParts[pi].measures.some((m, i) => m.index !== i)) {
      const part = partForWrite(pi)
      part.measures = part.measures.map((m, i) => (m.index === i ? m : { ...m, index: i }))
    }
  }

  return {
    score: { ...score, parts: newParts },
    newCursor: { partId, measureIndex: newCursorMeasureIdx, noteIndex: newCursorNoteIdx },
    consumedNoteIds,
  }
}

// ── insertDotAtCursor ─────────────────────────────────────────────────────────
// Replaces the note at cursor with a dot note of activeDuration (normalized to
// quarter-or-shorter). Uses placeSequence so it consumes ticks like a regular
// note insertion (Cases 1/2/3) rather than pushing subsequent notes right.

export function insertDotAtCursor(
  score: Score,
  cursor: CursorPosition,
  activeDuration: Duration,
): InsertResult {
  const { partId, measureIndex, noteIndex } = cursor
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return { score, newCursor: cursor }
  const measure = part.measures[measureIndex]
  if (!measure) return { score, newCursor: cursor }
  if (!measure.notes[noteIndex]) return { score, newCursor: cursor }

  const dotDuration: Duration =
    activeDuration === "whole" || activeDuration === "half" ? "quarter" : activeDuration

  return placeSequence(score, cursor, handleBeatCrossing(score, cursor, [makeDot(dotDuration)]))
}

// ── deleteAtCursor ────────────────────────────────────────────────────────────

export function deleteAtCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex, noteIndex } = cursor
  const newParts = score.parts.map((p) => {
    if (p.id !== partId) return p
    return {
      ...p,
      measures: p.measures.map((m, i) => {
        if (i !== measureIndex) return m
        const newNotes = m.notes.map((n, ni) => {
          if (ni !== noteIndex) return n
          return { ...n, id: makeId(), type: "rest" as const, degree: null, octave: 0, accidental: null, articulations: [], tied: false }
        })
        return { ...m, notes: newNotes }
      }),
    }
  })
  return { score: { ...score, parts: newParts }, newCursor: cursor }
}

// ── Per-note toggles (accidental / articulation / tie / octave) ───────────────

export function toggleAccidentalOnNote(
  score: Score,
  cursor: CursorPosition,
  accidental: Accidental,
): Score {
  const { partId, measureIndex, noteIndex } = cursor
  return {
    ...score,
    parts: score.parts.map((p) =>
      p.id !== partId ? p : {
        ...p,
        measures: p.measures.map((m, i) =>
          i !== measureIndex ? m : {
            ...m,
            notes: m.notes.map((n, ni) =>
              ni !== noteIndex ? n : {
                ...n,
                accidental: n.accidental === accidental ? null : accidental,
              }
            ),
          }
        ),
      }
    ),
  }
}

export function toggleArticulationOnNote(
  score: Score,
  cursor: CursorPosition,
  mark: ArticulationMark,
): Score {
  const { partId, measureIndex, noteIndex } = cursor
  return {
    ...score,
    parts: score.parts.map((p) =>
      p.id !== partId ? p : {
        ...p,
        measures: p.measures.map((m, i) =>
          i !== measureIndex ? m : {
            ...m,
            notes: m.notes.map((n, ni) => {
              if (ni !== noteIndex) return n
              const has = n.articulations.includes(mark)
              return {
                ...n,
                articulations: has
                  ? n.articulations.filter((a) => a !== mark)
                  : [...n.articulations, mark],
              }
            }),
          }
        ),
      }
    ),
  }
}

export function toggleTiedOnNote(score: Score, cursor: CursorPosition): Score {
  const { partId, measureIndex, noteIndex } = cursor
  return {
    ...score,
    parts: score.parts.map((p) =>
      p.id !== partId ? p : {
        ...p,
        measures: p.measures.map((m, i) =>
          i !== measureIndex ? m : {
            ...m,
            notes: m.notes.map((n, ni) =>
              ni !== noteIndex ? n : { ...n, tied: !n.tied }
            ),
          }
        ),
      }
    ),
  }
}

export function shiftOctaveOnNote(score: Score, cursor: CursorPosition, delta: 1 | -1): Score {
  const { partId, measureIndex, noteIndex } = cursor
  return {
    ...score,
    parts: score.parts.map((p) =>
      p.id !== partId ? p : {
        ...p,
        measures: p.measures.map((m, i) =>
          i !== measureIndex ? m : {
            ...m,
            notes: m.notes.map((n, ni) =>
              ni !== noteIndex ? n : { ...n, octave: clamp(n.octave + delta, -MAX_OCTAVE, MAX_OCTAVE) }
            ),
          }
        ),
      }
    ),
  }
}
