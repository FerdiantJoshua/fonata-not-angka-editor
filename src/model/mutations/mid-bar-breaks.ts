import type { Score, Measure, MidBarBreak, MidBarBreakBarline, Note } from "../types"
import { greedyFill, makeDot, makeRest } from "../accessors/note-factory"
import { noteTicks } from "../accessors/ticks"
import { EIGHTH_TICKS, resolveMidBarBreak, type MidBarBreakReason } from "../accessors/mid-bar-breaks"

export type AddMidBarBreakReason = MidBarBreakReason | "already-has-break"

function replaceBreaks(score: Score, midBarBreaks: MidBarBreak[]): Score {
  return { ...score, midBarBreaks: [...midBarBreaks].sort((a, b) => a.measureIndex - b.measureIndex) }
}

// Cuts whatever runs across `breakTick`, without changing what sounds:
// - a rest becomes rests,
// - a note or dot becomes itself plus sustain dots. It keeps its id, so lyrics, slurs and ties stay on it.
export function splitMeasureAt(measure: Measure, breakTick: number): Measure {
  const voiceTicks = new Map<number, number>()
  const notes = measure.notes.flatMap((note): Note[] => {
    const start = voiceTicks.get(note.voice) ?? 0
    const end = start + noteTicks(note)
    voiceTicks.set(note.voice, end)
    if (note.tuplet || start >= breakTick || end <= breakTick) return [note]
    const filler = note.type === "rest" ? makeRest : makeDot
    const head = greedyFill(breakTick - start, (duration, index) => (index === 0 ? { ...note, duration } : filler(duration, note.voice)))
    const tail = greedyFill(end - breakTick, (duration) => filler(duration, note.voice))
    return [...head, ...tail]
  })
  return { notes }
}

// Adds a break. On a bar that already has one at the same position, switches its kind and keeps its barline.
// - Rests in the way are split.
// - Held notes in the way are split only with `splitHeldNotes`; otherwise the break is refused and the parts are named.
export function addMidBarBreak(
  score: Score,
  measureIndex: number,
  eighthOffset: number,
  kind: MidBarBreak["kind"],
  options: { splitHeldNotes?: boolean } = {},
): { score: Score; rejected?: AddMidBarBreakReason; partNames?: string[] } {
  const existing = score.midBarBreaks.find((midBarBreak) => midBarBreak.measureIndex === measureIndex)
  if (existing && existing.eighthOffset !== eighthOffset) return { score, rejected: "already-has-break" }
  if (existing?.kind === kind) return { score }

  const check = resolveMidBarBreak(score, measureIndex, eighthOffset)
  const canSplit = !check.ok && (check.reason === "rest-crosses" || (check.reason === "note-crosses" && !!options.splitHeldNotes))
  if (!check.ok && !canSplit) return { score, rejected: check.reason, partNames: check.partNames }
  const roomy = canSplit
    ? { ...score, parts: score.parts.map((part) => ({
        ...part,
        measures: part.measures.map((measure, index) => (index === measureIndex ? splitMeasureAt(measure, eighthOffset * EIGHTH_TICKS) : measure)),
      })) }
    : score

  const others = score.midBarBreaks.filter((midBarBreak) => midBarBreak !== existing)
  const next: MidBarBreak = { measureIndex, eighthOffset, kind, barline: existing?.barline ?? "none" }
  return { score: replaceBreaks(roomy, [...others, next]) }
}

export function removeMidBarBreak(score: Score, measureIndex: number): { score: Score } {
  const remaining = score.midBarBreaks.filter((midBarBreak) => midBarBreak.measureIndex !== measureIndex)
  if (remaining.length === score.midBarBreaks.length) return { score }
  return { score: replaceBreaks(score, remaining) }
}

export function setMidBarBreakBarline(score: Score, measureIndex: number, barline: MidBarBreakBarline): { score: Score } {
  const existing = score.midBarBreaks.find((midBarBreak) => midBarBreak.measureIndex === measureIndex)
  if (!existing || existing.barline === barline) return { score }
  const next = score.midBarBreaks.map((midBarBreak) => (midBarBreak === existing ? { ...existing, barline } : midBarBreak))
  return { score: replaceBreaks(score, next) }
}
