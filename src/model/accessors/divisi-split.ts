import type { Score, Part, Note } from "../types"
import { CHORD_TICKS_PER_QUARTER, noteTicks } from "./ticks"
import { expectedMeasureLength, partById } from "./access"

// Read-only helpers behind Extract divisi (spec §3.14) and the post-import hint (§3.19).
// The extraction itself is in mutations/divisi-extraction.ts.

// ── Timing ───────────────────────────────────────────────────────────────────

// One tick grid for every part and bar, so spans compare across parts with different tuplets.
// A 32nd at this division is CHORD_TICKS_PER_QUARTER ticks, which every tuplet size divides.
export const FINE_TICKS_PER_QUARTER = CHORD_TICKS_PER_QUARTER * 8

export interface TimedNote {
  note: Note
  measureIndex: number
  noteIndex: number
  start: number   // absolute, FINE_TICKS_PER_QUARTER grid
  end: number
}

// Absolute start of each bar. Built from expected bar lengths, so parts stay aligned
// even when one part has a bar of the wrong length.
export function measureStartTicks(score: Score): number[] {
  const starts: number[] = []
  let tick = 0
  for (let measureIndex = 0; measureIndex < score.measureProperties.length; measureIndex++) {
    starts.push(tick)
    const length = expectedMeasureLength(score, measureIndex)
    tick += (4 * FINE_TICKS_PER_QUARTER * length.numerator) / length.denominator
  }
  return starts
}

// Every note of a part in score order, with absolute ticks.
export function flattenTimed(part: Part, starts: number[]): TimedNote[] {
  const flat: TimedNote[] = []
  part.measures.forEach((measure, measureIndex) => {
    let tick = starts[measureIndex] ?? 0
    measure.notes.forEach((note, noteIndex) => {
      const length = Math.round(noteTicks(note, FINE_TICKS_PER_QUARTER))
      flat.push({ note, measureIndex, noteIndex, start: tick, end: tick + length })
      tick += length
    })
  })
  return flat
}

// true where the part is silent: a rest, or a dot whose run head is a rest (or the part's start).
export function restLikeFlags(flat: TimedNote[]): boolean[] {
  let headIsRest = true
  return flat.map(({ note }) => {
    if (note.type !== "dot") headIsRest = note.type === "rest"
    return headIsRest
  })
}

// Index of the last sustain dot after flat[index] (index itself when no dot follows).
export function lastSustainIndex(flat: TimedNote[], index: number): number {
  let last = index
  while (last + 1 < flat.length && flat[last + 1].note.type === "dot") last++
  return last
}

// Is the target silent over [start, end)? Linear scan; callers keep the lists short enough.
export function isSpanSilent(flat: TimedNote[], restLike: boolean[], start: number, end: number): boolean {
  for (let i = 0; i < flat.length; i++) {
    if (flat[i].end <= start || flat[i].start >= end) continue
    if (!restLike[i]) return false
  }
  return true
}

// ── Target choice ────────────────────────────────────────────────────────────

export type DivisiTarget = { kind: "part"; partId: string } | { kind: "new" }

// The part below is a good target when it is silent under at least this share of the split notes.
export const DIVISI_FREE_RATIO_FOR_EXISTING = 0.5

function splitNoteStats(part: Part): { notes: number; split: number } {
  let notes = 0
  let split = 0
  for (const measure of part.measures) {
    for (const note of measure.notes) {
      if (note.type !== "note") continue
      notes++
      if (note.divisi && note.divisi.length > 0) split++
    }
  }
  return { notes, split }
}

// Share of the source's split notes (with their sustain dots) under which `target` is silent.
// 0 when the source has no split notes.
export function silentShareUnderSplits(score: Score, source: Part, target: Part): number {
  const starts = measureStartTicks(score)
  const sourceFlat = flattenTimed(source, starts)
  const targetFlat = flattenTimed(target, starts)
  const restLike = restLikeFlags(targetFlat)
  let split = 0
  let silent = 0
  sourceFlat.forEach((item, index) => {
    if (item.note.type !== "note" || !item.note.divisi?.length) return
    split++
    const end = sourceFlat[lastSustainIndex(sourceFlat, index)].end
    if (isSpanSilent(targetFlat, restLike, item.start, end)) silent++
  })
  return split === 0 ? 0 : silent / split
}

// Default target for a source part: the part below when it is mostly silent under the
// split notes, else a new part. Shared by the dialog and the post-import hint.
export function suggestDivisiTarget(score: Score, sourcePartId: string): DivisiTarget {
  const sourceIndex = score.parts.findIndex((part) => part.id === sourcePartId)
  const below = sourceIndex >= 0 ? score.parts[sourceIndex + 1] : undefined
  if (!below) return { kind: "new" }
  const share = silentShareUnderSplits(score, score.parts[sourceIndex], below)
  return share >= DIVISI_FREE_RATIO_FOR_EXISTING ? { kind: "part", partId: below.id } : { kind: "new" }
}

// ── Post-import hint ─────────────────────────────────────────────────────────

// A part is a hint candidate when it has at least this many split notes...
export const DIVISI_HINT_MIN_SPLIT_NOTES = 8
// ...and they are at least this share of its notes.
export const DIVISI_HINT_MIN_SPLIT_RATIO = 0.2

export interface DivisiSplitCandidate {
  sourcePartId: string
  target: DivisiTarget
}

// Parts that look like two parts sharing one staff, in part order, each with its suggested target.
export function detectDivisiSplitCandidates(score: Score): DivisiSplitCandidate[] {
  const candidates: DivisiSplitCandidate[] = []
  for (const part of score.parts) {
    const { notes, split } = splitNoteStats(part)
    if (split < DIVISI_HINT_MIN_SPLIT_NOTES || notes === 0 || split / notes < DIVISI_HINT_MIN_SPLIT_RATIO) continue
    candidates.push({ sourcePartId: part.id, target: suggestDivisiTarget(score, part.id) })
  }
  return candidates
}

// ── New part name ────────────────────────────────────────────────────────────

// Word appended to the source's name for a part made by Extract divisi: "S" → "S (lower)".
// The source name is never parsed, so "Soprano voice 1" can't turn into "Soprano voice 12".
export const EXTRACTED_PART_SUFFIX = "lower"

export function extractedPartName(score: Score, sourcePartId: string): string {
  const sourceName = partById(score, sourcePartId)?.name.trim() ?? ""
  const taken = new Set(score.parts.map((part) => part.name.trim().toLowerCase()))
  const base = `${sourceName} (${EXTRACTED_PART_SUFFIX})`
  if (!taken.has(base.toLowerCase())) return base
  for (let number = 2; ; number++) {
    const name = `${sourceName} (${EXTRACTED_PART_SUFFIX} ${number})`
    if (!taken.has(name.toLowerCase())) return name
  }
}
