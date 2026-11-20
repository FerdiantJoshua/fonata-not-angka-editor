import type { Score, Note, MeasureProperty, Duration, Accidental, ArticulationMark } from "../types"
import { DEFAULT_DIVISION, MAX_OCTAVE } from "../constants"
import { createMeasure, createMeasureProperty } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { noteTicks, durationTicks } from "../accessors/ticks"
import { expectedMeasureLength, pickupBeatOffsetTicks } from "../accessors/access"
import { makeRest, makeDot, greedyFill, withoutDivisi, shiftOctaveValue, splitRunAtBeats, ticksBeforeBoundary } from "../accessors/note-factory"
import { locateTupletGroupRange, tupletPosition } from "./tuplets"
import type { CursorPosition } from "../../store/useEditorStore"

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

// When an insertion crosses a beat boundary, split insertSeq so that:
//   • The portion fitting in the current beat becomes pitch-note(s) + dot(s).
//   • The overflow into the next beat(s)/bar(s) becomes dot note(s).
// This keeps notes beat-aligned per not angka notation conventions. The split itself is
// splitRunAtBeats (shared with MusicXML import); this function only finds the cursor's offset.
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
  const expected = expectedMeasureLength(score, measureIndex)
  const barLengthTicks = (4 * DEFAULT_DIVISION * expected.numerator) / expected.denominator
  const remainingBeforeBoundary = ticksBeforeBoundary(
    cursorOffset, beatSize, pickupBeatOffsetTicks(score, measureIndex), barLengthTicks,
  )

  const insertTicks = insertSeq.reduce((s, n) => s + noteTicks(n), 0)
  if (insertTicks <= remainingBeforeBoundary) return insertSeq

  const pitchNote = insertSeq.find((n) => n.type === "note") ?? insertSeq[0]
  return splitRunAtBeats(
    insertTicks,
    remainingBeforeBoundary,
    (duration) => ({ ...pitchNote, id: makeId(), duration }),
    (duration) => makeDot(duration, pitchNote.voice),
  )
}

// ── Instructive rejection messages ───────────────────────────────────────────

const DURATION_NAME: Record<Duration, string> = {
  whole: "whole note", half: "half note", quarter: "quarter", eighth: "eighth", sixteenth: "16th", thirtysecond: "32nd",
}
const LONGEST_FIRST: Duration[] = ["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond"]

function withArticle(name: string): string {
  return /^[aeiou8]/.test(name) ? `an ${name}` : `a ${name}`
}

// Message for an entry that would run past the barline: the longest duration that still fits,
// and how to hold longer (tie into the next bar).
function barlineOverflowMessage(score: Score, cursor: CursorPosition, duration: Duration, kind: "note" | "rest"): string {
  const measure = score.parts.find((p) => p.id === cursor.partId)?.measures[cursor.measureIndex]
  const cursorOffset = measure ? measure.notes.slice(0, cursor.noteIndex).reduce((sum, n) => sum + noteTicks(n), 0) : 0
  const expected = expectedMeasureLength(score, cursor.measureIndex)
  const remainingInBar = (4 * DEFAULT_DIVISION * expected.numerator) / expected.denominator - cursorOffset
  const fits = LONGEST_FIRST.find((d) => durationTicks(d) <= remainingInBar)
  const tooLong = `${withArticle(DURATION_NAME[duration])} here runs past the barline, and a note can't spill into the next bar.`
  if (!fits) return `${tooLong[0].toUpperCase()}${tooLong.slice(1)}`
  const advice = kind === "note"
    ? `Enter ${withArticle(DURATION_NAME[fits])} (the longest that fits), then press - to tie it to the first note of the next bar.`
    : `Enter ${withArticle(DURATION_NAME[fits])} rest (the longest that fits), then continue in the next bar.`
  return `${tooLong[0].toUpperCase()}${tooLong.slice(1)} ${advice}`
}

// Swaps a dot-split rejection's message for barlineOverflowMessage.
function explainBarlineOverflow(result: InsertResult, score: Score, cursor: CursorPosition, duration: Duration, kind: "note" | "rest"): InsertResult {
  if (result.warning?.type !== "dot-split") return result
  return { ...result, warning: { ...result.warning, message: barlineOverflowMessage(score, cursor, duration, kind) } }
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
// note, never resized). A result that is no longer a "note" loses its split pitches.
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
          notes: m.notes.map((n, ni) => {
            if (ni !== noteIndex) return n
            const built = build(n)
            return built.type === "note" ? built : withoutDivisi(built)
          }),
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
      warning: { type: "tuplet-overflow", message: "Not enough room left in this tuplet. Use a shorter duration, or remove the tuplet first (select it and press its Alt+number again)." },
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

  return explainBarlineOverflow(placeSequence(score, cursor, handleBeatCrossing(score, cursor, insertSeq)), score, cursor, duration, "note")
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

// ── replaceDurationAtCursor (select-mode duration re-place) ────────────────────
// Re-places at a new duration via insert's tick-consume/rest-fill, seeded from the existing slot's
// identity. Cursor never advances, only clamps if the note count shrank.

// First note keeps the existing id (not regenerated) so lyrics/annotations/slurs stay attached.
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
      ...(existing.divisi ? { divisi: existing.divisi } : {}),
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

  const kind = existing.type === "rest" ? "rest" : "note"
  const result = explainBarlineOverflow(placeSequence(score, cursor, handleBeatCrossing(score, cursor, replaceSeq)), score, cursor, duration, kind)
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

// Phase 1: walk forward consuming notes until insertTicks is covered, auto-appending measures when the score runs out.
function buildConsumeChain(
  newParts: Score["parts"],
  partForWrite: (i: number) => Score["parts"][number],
  partIdx: number,
  cursor: CursorPosition,
  insertTicks: number,
  timeSignature: Score["timeSignature"],
  propertiesForWrite: () => MeasureProperty[],
): { consumeChain: ConsumeEntry[]; availTicks: number } {
  let availTicks = 0
  const consumeChain: ConsumeEntry[] = []

  const firstPart = newParts[partIdx]
  let mIdx = cursor.measureIndex
  let nIdx = cursor.noteIndex

  outer: while (true) {
    if (mIdx >= firstPart.measures.length) {
      // Auto-append a new measure to all parts, and one shared MeasureProperty entry
      const mp = propertiesForWrite()
      const prevLast = mp.length - 1
      if (prevLast >= 0) {
        const prevBarline = mp[prevLast].barlineEnd
        mp[prevLast] = { ...mp[prevLast], barlineEnd: prevBarline === "final" ? "normal" : prevBarline }
      }
      for (let pi = 0; pi < newParts.length; pi++) {
        const part = partForWrite(pi)
        part.measures.push(createMeasure(timeSignature))
      }
      mp.push(createMeasureProperty("final"))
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

// Phase 3: splice insertSeq into the consumed measures, rest-filling leftover ticks. Mutates newParts in place.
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

// Phase 4: rejects (caller returns the original score) a dot split from its head note, or a tuplet
// group split across measures.
// - Paste can hit both.
// - Note entry can hit dot-split: a note past the barline puts its overflow dots in the next bar.
// Callers swap in a how-to-fix message (barlineOverflowMessage, pasteAtCursor).
function validateDotAndTupletPlacement(
  insertSeq: Note[],
  seqNoteMeasureIdx: Map<string, number>,
): ValidationWarning | null {
  let headMi: number | undefined
  for (const n of insertSeq) {
    const mi = seqNoteMeasureIdx.get(n.id)
    if (n.type === "dot") {
      if (headMi !== undefined && mi !== headMi) {
        return { type: "dot-split", message: "A held note (a note and its dots) would be cut by the barline." }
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
          return { type: "tuplet-split", message: "A tuplet would be cut by the barline." }
        }
      }
    }
  }

  return null
}

// Core placement engine (Replace-with-Remainder-Fill). insertSeq must be quarter-or-shorter
// (whole/half already expanded); any note type at/after cursor is consumable, not just rests.
export function placeSequence(
  score: Score,
  cursor: CursorPosition,
  insertSeq: Note[],
): InsertResult {
  const insertTicks = insertSeq.reduce((sum, n) => sum + noteTicks(n), 0)

  // Copy-on-write: clone a part only when actually written, so untouched parts/measures keep
  // reference identity (renderer memos, zundo snapshots see minimal churn).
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

  // Copy-on-write: only clone measureProperties if the auto-append loop actually writes to it —
  // an in-place write would write through to the previous score object and corrupt undo history.
  let measureProperties = score.measureProperties
  const propertiesForWrite = (): MeasureProperty[] => {
    if (measureProperties === score.measureProperties) {
      measureProperties = score.measureProperties.slice()
    }
    return measureProperties
  }

  const { consumeChain, availTicks } = buildConsumeChain(
    newParts, partForWrite, partIdx, cursor, insertTicks, score.timeSignature, propertiesForWrite,
  )

  if (availTicks < insertTicks) {
    return {
      score,
      newCursor: cursor,
      warning: { type: "over-wide", message: "This is longer than the room left, even with a new bar. Use a shorter duration." },
    }
  }

  const consumeEnd = trimChain(consumeChain, insertTicks)

  // Captured before splicing — paste uses this to detach stale slur/annotation/lyric references.
  const consumedNoteIds: string[] = []
  for (let i = 0; i < consumeEnd; i++) {
    const { measureIdx, noteIdx } = consumeChain[i]
    consumedNoteIds.push(newParts[partIdx].measures[measureIdx].notes[noteIdx].id)
  }

  const { newCursorMeasureIdx, newCursorNoteIdx, seqNoteMeasureIdx } =
    distributeSequence(newParts, partIdx, cursor, insertSeq, insertTicks, consumeChain, consumeEnd)

  const warning = validateDotAndTupletPlacement(insertSeq, seqNoteMeasureIdx)
  if (warning) return { score, newCursor: cursor, warning }

  return {
    score: { ...score, parts: newParts, measureProperties },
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
              ni !== noteIndex ? n : { ...n, octave: shiftOctaveValue(n.octave, delta) }
            ),
          }
        ),
      }
    ),
  }
}

// ── Range octave shift ───────────────────────────────────────────────────────

export type RangeOctaveShiftResult = { score: Score } | { error: string }

// Moves every sounding note of a range (and its split pitches) by one octave.
// Rests and dots stay as they are.
//
// Blocked, with nothing changed, when a pitch inside ±MAX_OCTAVE would leave it.
// A pitch already outside moves freely, so an imported 6-dot note can come back.
export function shiftOctaveOnRange(
  score: Score,
  partId: string,
  noteIds: string[],
  delta: 1 | -1,
): RangeOctaveShiftResult {
  const inRange = new Set(noteIds)
  const wouldLeaveLimit = (octave: number) =>
    Math.abs(octave) <= MAX_OCTAVE && Math.abs(octave + delta) > MAX_OCTAVE

  const part = score.parts.find((candidate) => candidate.id === partId)
  if (!part) return { score }
  for (const measure of part.measures) {
    for (const note of measure.notes) {
      if (!inRange.has(note.id) || note.type !== "note") continue
      const octaves = [note.octave, ...(note.divisi ?? []).map((pitch) => pitch.octave)]
      if (octaves.some(wouldLeaveLimit)) {
        return { error: `That range would pass the ${MAX_OCTAVE}-dot limit, so nothing moved.` }
      }
    }
  }

  return {
    score: {
      ...score,
      parts: score.parts.map((candidate) =>
        candidate.id !== partId ? candidate : {
          ...candidate,
          measures: candidate.measures.map((measure) => ({
            ...measure,
            notes: measure.notes.map((note) => {
              if (!inRange.has(note.id) || note.type !== "note") return note
              const shifted = { ...note, octave: shiftOctaveValue(note.octave, delta) }
              if (!note.divisi) return shifted
              return {
                ...shifted,
                divisi: note.divisi.map((pitch) => ({ ...pitch, octave: shiftOctaveValue(pitch.octave, delta) })),
              }
            }),
          })),
        },
      ),
    },
  }
}
