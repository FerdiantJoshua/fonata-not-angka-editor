import type {
  Score, Part, Note, Duration, Accidental, ArticulationMark, Slur, Syllable, Annotation, AnnotationType,
} from "./types"
import { DEFAULT_DIVISION } from "./constants"
import { createMeasure } from "./factory"
import type { CursorPosition, EditorState } from "../store/useEditorStore"
import { clamp } from "@/lib/utils";

// ── Module constants  ────────────────────────────────────────────────────────────

const MAX_OCTAVE = 4;

// ── ID generation ────────────────────────────────────────────────────────────

let _counter = 0
function makeId(): string {
  return `m${Date.now().toString(36)}${(++_counter).toString(36)}`
}

// ── Duration ↔ ticks ─────────────────────────────────────────────────────────

const DURATION_DENOMINATOR: Record<Duration, number> = {
  whole: 1, half: 2, quarter: 4, eighth: 8, sixteenth: 16, thirtysecond: 32,
}

function durationTicks(duration: Duration): number {
  return (4 * DEFAULT_DIVISION) / DURATION_DENOMINATOR[duration]
}

// Quarter plus dot normalized durations (non-tuplet model invariant).
// These are the only two durations that can represent "whole" and "half" lengths.
const WHOLE_TICKS = durationTicks("quarter") * 4
const HALF_TICKS  = durationTicks("quarter") * 2

// ── Greedy rest decomposition ─────────────────────────────────────────────────
// Produces a sequence of rest Notes that fill exactly `ticks` ticks.
// Uses whole→half→quarter→eighth→sixteenth→thirtysecond ordering.
// Note: "whole"/"half" are NOT valid non-tuplet durations per model invariant, so
// we decompose into quarter rests instead for those tick values.

const REST_DURATIONS: Duration[] = ["quarter", "eighth", "sixteenth", "thirtysecond"]

function greedyRestFill(ticks: number): Note[] {
  const notes: Note[] = []
  let remaining = ticks

  // Handle whole-note-sized chunks as 4 quarter rests
  while (remaining >= WHOLE_TICKS) {
    for (let i = 0; i < 4; i++) {
      notes.push(makeRest("quarter"))
    }
    remaining -= WHOLE_TICKS
  }
  // Handle half-note-sized chunks as 2 quarter rests
  while (remaining >= HALF_TICKS) {
    for (let i = 0; i < 2; i++) {
      notes.push(makeRest("quarter"))
    }
    remaining -= HALF_TICKS
  }
  // Remaining: quarter or smaller
  for (const dur of REST_DURATIONS) {
    const t = durationTicks(dur)
    while (remaining >= t) {
      notes.push(makeRest(dur))
      remaining -= t
    }
  }

  return notes
}

function makeRest(duration: Duration): Note {
  return {
    id: makeId(),
    type: "rest",
    degree: null,
    octave: 0,
    accidental: null,
    duration,
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

// ── Greedy dot fill ───────────────────────────────────────────────────────────
// Like greedyRestFill but produces dot notes (sustain markers) instead of rests.
// Used when a note overflows a beat/bar boundary — the overflow becomes dots.

function greedyDotFill(ticks: number): Note[] {
  const notes: Note[] = []
  let remaining = ticks
  for (const dur of REST_DURATIONS) {
    const t = durationTicks(dur)
    while (remaining >= t) {
      notes.push({
        id: makeId(),
        type: "dot",
        degree: null,
        octave: 0,
        accidental: null,
        duration: dur,
        voice: 1,
        tuplet: null,
        tied: false,
        articulations: [],
      })
      remaining -= t
    }
  }
  return notes
}

// Decompose `ticks` into: first note = pitchNote with adjusted duration,
// subsequent = dot notes. Fills the current-beat portion of a beat-crossing insert.
function buildPitchAndDots(ticks: number, pitchNote: Note): Note[] {
  const notes: Note[] = []
  let remaining = ticks
  let isFirst = true
  for (const dur of REST_DURATIONS) {
    const t = durationTicks(dur)
    while (remaining >= t) {
      if (isFirst) {
        notes.push({ ...pitchNote, id: makeId(), duration: dur })
        isFirst = false
      } else {
        notes.push({
          id: makeId(),
          type: "dot",
          degree: null,
          octave: 0,
          accidental: null,
          duration: dur,
          voice: pitchNote.voice,
          tuplet: null,
          tied: false,
          articulations: [],
        })
      }
      remaining -= t
    }
  }
  return notes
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

// ── Measure tick total ────────────────────────────────────────────────────────

function measureTotalTicks(timeSignature: { numerator: number; denominator: number }): number {
  const unitTicks = (4 * DEFAULT_DIVISION) / timeSignature.denominator
  return unitTicks * timeSignature.numerator
}

// ── Note ticks (non-tuplet only; mutations only deal with non-tuplet notes) ──

function noteTicks(note: Note): number {
  return durationTicks(note.duration)
}

// ── insertNoteAtCursor ───────────────────────────────────────────────────────
// §3.4.1 Cases 1, 2, 3 + cross-measure (task 2.2, 2.3)

export interface InsertNoteOptions {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  duration: Duration
  octave: number
  accidental: Accidental | null
  articulations: ArticulationMark[]
}

export interface MutationResult {
  score: Score
  newCursor: CursorPosition
}

export interface ValidationWarning {
  type: "over-wide"
  message: string
}

export interface InsertResult {
  score: Score
  newCursor: CursorPosition
  warning?: ValidationWarning
}

// Expand Whole/Half pitch into [note q, dot q, ...] sequence
function expandPitch(opts: InsertNoteOptions): Note[] {
  const { degree, octave, accidental, articulations } = opts
  const baseNote: Note = {
    id: makeId(),
    type: "note",
    degree,
    octave,
    accidental,
    duration: "quarter",
    voice: 1,
    tuplet: null,
    tied: false,
    articulations,
  }
  const dotNote: Note = {
    id: makeId(),
    type: "dot",
    degree: null,
    octave: 0,
    accidental: null,
    duration: "quarter",
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }

  if (opts.duration === "whole") {
    // [note q, dot q, dot q, dot q]
    return [baseNote, { ...dotNote, id: makeId() }, { ...dotNote, id: makeId() }, { ...dotNote, id: makeId() }]
  } else {
    // half: [note q, dot q]
    return [baseNote, { ...dotNote, id: makeId() }]
  }
}

// Expand Whole/Half rest into quarter rests
function expandRest(duration: "whole" | "half"): Note[] {
  const count = duration === "whole" ? 4 : 2
  return Array.from({ length: count }, () => makeRest("quarter"))
}

export function insertNoteAtCursor(
  score: Score,
  cursor: CursorPosition,
  opts: InsertNoteOptions,
): InsertResult {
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
      accidental: opts.accidental,
      duration,
      voice: 1,
      tuplet: null,
      tied: false,
      articulations: opts.articulations,
    }]
  }

  return placeSequence(score, cursor, handleBeatCrossing(score, cursor, insertSeq))
}

export function insertRestAtCursor(
  score: Score,
  cursor: CursorPosition,
  duration: Duration,
): InsertResult {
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

// Core placement engine — handles the §3.4.1 Replace-with-Remainder-Fill model.
// insertSeq must use only quarter-or-shorter durations (whole/half already expanded).
// Any note type at cursor position and beyond is consumable (not just rests).
// insertSeq is distributed across measures when the sequence overflows the current measure.
function placeSequence(
  score: Score,
  cursor: CursorPosition,
  insertSeq: Note[],
): InsertResult {
  const insertTicks = insertSeq.reduce((sum, n) => sum + noteTicks(n), 0)
  const totalMeasureTicks = measureTotalTicks(score.timeSignature)

  if (insertTicks > totalMeasureTicks) {
    return {
      score,
      newCursor: cursor,
      warning: { type: "over-wide", message: "Entry is wider than one measure and was rejected." },
    }
  }

  const newParts = score.parts.map((p) => ({ ...p, measures: p.measures.map((m) => ({ ...m, notes: [...m.notes] })) }))

  const { partId, measureIndex, noteIndex } = cursor
  const partIdx = newParts.findIndex((p) => p.id === partId)
  if (partIdx < 0) return { score, newCursor: cursor }

  let availTicks = 0
  const consumeChain: Array<{ partIdx: number; measureIdx: number; noteIdx: number; ticks: number }> = []

  const firstPart = newParts[partIdx]
  let mIdx = measureIndex
  let nIdx = noteIndex

  outer: while (true) {
    if (mIdx >= firstPart.measures.length) {
      // Auto-append a new measure to all parts
      const prevLast = firstPart.measures.length - 1
      if (prevLast >= 0) {
        const prevBarline = firstPart.measures[prevLast].barlineEnd
        firstPart.measures[prevLast] = { ...firstPart.measures[prevLast], barlineEnd: prevBarline === "final" ? "normal" : prevBarline }
      }
      for (const part of newParts) {
        const partNewM = createMeasure(part.measures.length, score.timeSignature, "final")
        part.measures.push({ ...partNewM, notes: [...partNewM.notes] })
      }
      if (availTicks + totalMeasureTicks < insertTicks) {
        return {
          score,
          newCursor: cursor,
          warning: { type: "over-wide", message: "Entry is wider than one measure and was rejected." },
        }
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

  if (availTicks < insertTicks) {
    return {
      score,
      newCursor: cursor,
      warning: { type: "over-wide", message: "Not enough space to place entry." },
    }
  }

  // Trim chain to exactly insertTicks consumed
  let consumed = 0
  let consumeEnd = 0
  for (let i = 0; i < consumeChain.length; i++) {
    consumed += consumeChain[i].ticks
    consumeEnd = i + 1
    if (consumed >= insertTicks) break
  }

  // Group consumed entries by measure (indices are already sorted ascending)
  const byMeasure = new Map<number, number[]>()
  for (let i = 0; i < consumeEnd; i++) {
    const { measureIdx, noteIdx } = consumeChain[i]
    if (!byMeasure.has(measureIdx)) byMeasure.set(measureIdx, [])
    byMeasure.get(measureIdx)!.push(noteIdx)
  }

  const sortedMeasureIdxs = Array.from(byMeasure.keys()).sort((a, b) => a - b)
  const lastMi = sortedMeasureIdxs[sortedMeasureIdxs.length - 1]

  // Distribute insertSeq notes across consumed measures.
  // Each measure gets the insertSeq notes whose ticks fit within that measure's consumed budget,
  // plus a remainder-rest fill for any leftover ticks in that measure.
  // Because insertSeq notes are quarter-or-shorter and measures are quarter-aligned,
  // note boundaries always align with measure boundaries.
  let seqCursor = 0
  let seqTicksPlaced = 0
  let newCursorMeasureIdx = measureIndex
  let newCursorNoteIdx = noteIndex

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

  for (const part of newParts) {
    part.measures = part.measures.map((m, i) => ({ ...m, index: i }))
  }

  return {
    score: { ...score, parts: newParts },
    newCursor: { partId, measureIndex: newCursorMeasureIdx, noteIndex: newCursorNoteIdx },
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

  const dotNote: Note = {
    id: makeId(),
    type: "dot",
    degree: null,
    octave: 0,
    accidental: null,
    duration: dotDuration,
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }

  return placeSequence(score, cursor, handleBeatCrossing(score, cursor, [dotNote]))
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

// ── moveCursor ───────────────────────────────────────────────────────────────

export function moveCursor(
  score: Score,
  cursor: CursorPosition,
  direction: "left" | "right" | "up" | "down",
): CursorPosition {
  const { partId, measureIndex, noteIndex } = cursor

  if (direction === "right" || direction === "left") {
    const part = score.parts.find((p) => p.id === partId)
    if (!part) return cursor
    const delta = direction === "right" ? 1 : -1
    const measure = part.measures[measureIndex]
    const nextNoteIdx = noteIndex + delta

    if (direction === "right") {
      if (nextNoteIdx < (measure?.notes.length ?? 0)) {
        return { partId, measureIndex, noteIndex: nextNoteIdx }
      }
      // Cross measure
      if (measureIndex + 1 < part.measures.length) {
        return { partId, measureIndex: measureIndex + 1, noteIndex: 0 }
      }
      return cursor  // clamp at end
    } else {
      if (nextNoteIdx >= 0) {
        return { partId, measureIndex, noteIndex: nextNoteIdx }
      }
      // Cross measure
      if (measureIndex > 0) {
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
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return cursor
  const nextMeasureIdx = measureIndex + 1
  if (nextMeasureIdx >= part.measures.length) return cursor
  return { partId, measureIndex: nextMeasureIdx, noteIndex: 0 }
}

export function moveToPrevMeasure(score: Score, cursor: CursorPosition): CursorPosition {
  const { partId, measureIndex } = cursor
  if (measureIndex <= 0) return cursor
  return { partId, measureIndex: measureIndex - 1, noteIndex: 0 }
}

// ── insertMeasureAfterCursor ─────────────────────────────────────────────────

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

  const newCursor: CursorPosition = { partId, measureIndex: insertAt, noteIndex: 0 }
  return { score: { ...score, parts: newParts }, newCursor }
}

// ── deleteMeasureAtCursor ────────────────────────────────────────────────────

export function deleteMeasureAtCursor(score: Score, cursor: CursorPosition): MutationResult {
  const { partId, measureIndex } = cursor
  const totalMeasures = score.parts[0]?.measures.length ?? 0
  if (totalMeasures <= 1) return { score, newCursor: cursor }  // can't delete last measure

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

  const newCursor: CursorPosition = { partId, measureIndex: newMeasureIdx, noteIndex: Math.max(0, noteIndex) }
  return { score: { ...score, parts: newParts }, newCursor }
}

// ── measureHasNonRest ─────────────────────────────────────────────────────────

export function measureHasNonRest(score: Score, partId: string, measureIndex: number): boolean {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return false
  const measure = part.measures[measureIndex]
  if (!measure) return false
  return measure.notes.some((n) => n.type === "note" || n.type === "dot")
}

// ── toggleAccidental ─────────────────────────────────────────────────────────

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

// ── toggleArticulation ────────────────────────────────────────────────────────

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

// ── toggleTied ────────────────────────────────────────────────────────────────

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

// ── shiftOctave ───────────────────────────────────────────────────────────────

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

// ── resolveNoteSequence ───────────────────────────────────────────────────────
// Returns an ordered flat list of note IDs for the given part + voice across all measures.

export function resolveNoteSequence(score: Score, partId: string, voice: number): string[] {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return []
  const ids: string[] = []
  for (const measure of part.measures) {
    for (const note of measure.notes) {
      if (note.voice === voice) ids.push(note.id)
    }
  }
  return ids
}

// Internal: resolve a note ID to a CursorPosition within the given part.
function noteIdToCursorPosition(score: Score, partId: string, noteId: string): CursorPosition | null {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return null
  for (let mi = 0; mi < part.measures.length; mi++) {
    const m = part.measures[mi]
    for (let ni = 0; ni < m.notes.length; ni++) {
      if (m.notes[ni].id === noteId) return { partId, measureIndex: mi, noteIndex: ni }
    }
  }
  return null
}

// Internal: advance one slot in a pre-built ID sequence, returning the new position and
// its index in the sequence. Returns null if currentId is not in seq or already at boundary.
function stepInSequence(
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

// ── extendSelection ────────────────────────────────────────────────────────────
// Moves the cursor one step left or right within the anchor's part+voice, extending
// or contracting the selection range. Sets selectionAnchor on the first call.

export function extendSelection(
  score: Score,
  editorState: EditorState,
  direction: "left" | "right",
): Partial<EditorState> {
  const { cursorPosition, selectionAnchor } = editorState
  if (!cursorPosition) return {}

  const anchor = selectionAnchor ?? cursorPosition

  const anchorPart = score.parts.find((p) => p.id === anchor.partId)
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

  const step = stepInSequence(score, anchor.partId, seq, cursorNote.id, direction === "right" ? "next" : "prev")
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
// mirrored across parts). Never touches score.annotations.
export function setMeasureKeyChange(
  score: Score,
  measureIndex: number,
  keyName: string | null,
): { score: Score } {
  return {
    score: {
      ...score,
      parts: score.parts.map((p) => ({
        ...p,
        measures: p.measures.map((m, i) => (i === measureIndex ? { ...m, keyChange: keyName } : m)),
      })),
    },
  }
}

// Move the annotation cursor one slot forward/back over the all-slots ordered sequence
// (notes, rests, dots) of the cursor's part+voice. Clamps at the part boundary (no wrap).
export function annotationCursorStep(
  score: Score,
  cursor: CursorPosition,
  direction: "next" | "prev",
): CursorPosition {
  const part = score.parts.find((p) => p.id === cursor.partId)
  if (!part) return cursor
  const curNote = part.measures[cursor.measureIndex]?.notes[cursor.noteIndex]
  if (!curNote) return cursor
  const seq = resolveNoteSequence(score, cursor.partId, curNote.voice)
  const step = stepInSequence(score, cursor.partId, seq, curNote.id, direction)
  return step?.pos ?? cursor
}

// ── Lyric helpers & mutations (M4) ─────────────────────────────────────────────

// Move the lyric cursor one slot forward/back, stopping on every slot (notes, rests, dots).
// Clamps at the part boundary (no wrap, no append).
export function lyricCursorStep(
  score: Score,
  cursor: CursorPosition,
  direction: "next" | "prev",
): CursorPosition {
  const part = score.parts.find((p) => p.id === cursor.partId)
  if (!part) return cursor
  const curNote = part.measures[cursor.measureIndex]?.notes[cursor.noteIndex]
  if (!curNote) return cursor
  const seq = resolveNoteSequence(score, cursor.partId, curNote.voice)
  const step = stepInSequence(score, cursor.partId, seq, curNote.id, direction)
  return step?.pos ?? cursor
}

// Internal: replace one part by id, leaving others untouched.
function mapPartById(score: Score, partId: string, fn: (part: Score["parts"][number]) => Score["parts"][number]): Score {
  return { ...score, parts: score.parts.map((p) => (p.id === partId ? fn(p) : p)) }
}

// Create verse 1 if the part has no lyric lines. Returns the index of the first verse.
export function ensureFirstVerse(score: Score, partId: string): { score: Score; verseIndex: number } {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return { score, verseIndex: 0 }
  if (part.lyricLines.length > 0) return { score, verseIndex: 0 }
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: [{ verseNumber: 1, syllables: {} }],
  }))
  return { score: newScore, verseIndex: 0 }
}

// Append a new empty verse with the next verseNumber. Returns its index.
export function addVerse(score: Score, partId: string): { score: Score; verseIndex: number } {
  const part = score.parts.find((p) => p.id === partId)
  if (!part) return { score, verseIndex: 0 }
  const nextNumber = part.lyricLines.length + 1
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: [...p.lyricLines, { verseNumber: nextNumber, syllables: {} }],
  }))
  return { score: newScore, verseIndex: nextNumber - 1 }
}

// Remove the verse at verseIndex; renumber remaining verses contiguously from 1.
export function removeVerse(score: Score, partId: string, verseIndex: number): { score: Score } {
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines
      .filter((_, i) => i !== verseIndex)
      .map((line, i) => ({ ...line, verseNumber: i + 1 })),
  }))
  return { score: newScore }
}

// Single commit path: write (or clear) the syllable for noteId in the given verse.
// Empty text + "none" removes the syllable; empty text + "extend" stores a melisma
// continuation { text: "", connector: "extend" }.
export function setSyllable(
  score: Score,
  partId: string,
  verseIndex: number,
  noteId: string,
  text: string,
  connector: Syllable["connector"],
): { score: Score } {
  const part = score.parts.find((p) => p.id === partId)
  if (!part || verseIndex < 0 || verseIndex >= part.lyricLines.length) return { score }
  const newScore = mapPartById(score, partId, (p) => ({
    ...p,
    lyricLines: p.lyricLines.map((line, i) => {
      if (i !== verseIndex) return line
      const syllables = { ...line.syllables }
      if (text === "" && connector === "none") {
        delete syllables[noteId]
      } else {
        syllables[noteId] = { text, connector }
      }
      return { ...line, syllables }
    }),
  }))
  return { score: newScore }
}

// ── Part management (M6) ────────────────────────────────────────────────────

const PART_NAME_DEFAULTS = ["S", "A", "T", "B", "Dsc."]

const PART_COLOR_MAP: Record<string, string> = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
}

function nextPartName(existingNames: string[]): string {
  const used = new Set(existingNames)
  for (const name of PART_NAME_DEFAULTS) {
    if (!used.has(name)) return name
  }
  let n = existingNames.length + 1
  while (used.has(`V${n}`)) n++
  return `V${n}`
}

// Walks timeSignatureChange marks (on parts[0], the score-wide SSOT copy) from
// measure 0 up to measureIndex to find the meter in effect there.
function effectiveTimeSignatureAt(
  score: Score,
  measureIndex: number,
): { numerator: number; denominator: number } {
  const source = score.parts[0]
  let timeSignature = score.timeSignature
  if (!source) return timeSignature
  for (let i = 0; i <= measureIndex; i++) {
    const change = source.measures[i]?.timeSignatureChange
    if (change) timeSignature = change
  }
  return timeSignature
}

// Appends a new Part whose measures mirror the structural attributes (barlineEnd,
// keyChange, timeSignatureChange, collapsed, collapseGroupSize) of score.parts[0],
// with fresh rest-filled notes. No part-count cap.
export function addPart(score: Score): { score: Score; newPartId: string } {
  const source = score.parts[0]
  const id = makeId()
  const name = nextPartName(score.parts.map((p) => p.name))
  const color = PART_COLOR_MAP[name] ?? "var(--primary)"

  const measures = source
    ? source.measures.map((m) => {
        const timeSignature = effectiveTimeSignatureAt(score, m.index)
        const fresh = createMeasure(m.index, timeSignature, m.barlineEnd)
        return {
          ...fresh,
          timeSignatureChange: m.timeSignatureChange,
          keyChange: m.keyChange,
          collapsed: m.collapsed,
          collapseGroupSize: m.collapseGroupSize,
        }
      })
    : []

  const newPart: Part = {
    id,
    name,
    color,
    visible: true,
    measures,
    lyricLines: [],
  }

  return { score: { ...score, parts: [...score.parts, newPart] }, newPartId: id }
}

// Removes a part along with its slurs and part-anchored annotations (system
// partId:null annotations are untouched), and repairs editor state that
// referenced the removed part. No-op when partId is the sole remaining part.
export function removePart(
  score: Score,
  partId: string,
  editorState: EditorState,
): { score: Score; editorState: EditorState } {
  if (score.parts.length <= 1) return { score, editorState }

  const nextParts = score.parts.filter((p) => p.id !== partId)
  const nextScore: Score = {
    ...score,
    parts: nextParts,
    slurs: score.slurs.filter((s) => s.partId !== partId),
    annotations: score.annotations.filter((a) => a.partId !== partId),
  }

  const referencedRemovedPart = (pos: CursorPosition | null | undefined): boolean =>
    !!pos && pos.partId === partId

  let nextEditorState = editorState

  if (editorState.activePart === partId || referencedRemovedPart(editorState.cursorPosition)) {
    const visibleParts = nextParts.filter((p) => p.visible)
    const fallback = visibleParts[0] ?? nextParts[0]
    const measureIndex = editorState.cursorPosition?.measureIndex ?? 0
    const measure = fallback?.measures[measureIndex]
    const noteIndex = measure ? clamp(editorState.cursorPosition?.noteIndex ?? 0, 0, measure.notes.length - 1) : 0

    nextEditorState = {
      ...nextEditorState,
      activePart: fallback?.id ?? null,
      cursorPosition: fallback ? { partId: fallback.id, measureIndex, noteIndex } : null,
    }
  }

  if (
    (editorState.selection && editorState.selection.length > 0 && editorState.activePart === partId) ||
    referencedRemovedPart(editorState.selectionAnchor)
  ) {
    nextEditorState = { ...nextEditorState, selection: null, selectionAnchor: null }
  }

  return { score: nextScore, editorState: nextEditorState }
}
