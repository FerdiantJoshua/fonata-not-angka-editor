import type { Score, Part, Measure, Note, Duration } from "../types"
import { partById, effectiveTimeSignatures } from "../accessors/access"
import { durationTicks, noteTicks, DURATION_DENOMINATOR } from "../accessors/ticks"
import { makeDot, makeRest, greedyFill } from "../accessors/note-factory"

// ── Tuplet toggle ─────────────────────────────────────────────────────────────
// Apply requires the selection's total to be a whole-beat multiple divisible into a representable
// member duration; un-tuplet (same ratio re-applied) redistributes the total evenly rather than
// naively stripping the flag, which would lose or gain ticks.

export type TupletRejectReason =
  | "empty-selection"
  | "not-contiguous"
  | "invalid-member-shape"
  | "tuplet-nesting"
  | "not-beat-multiple"
  | "invalid-member-duration"

// Non-blocking — the mutation still succeeds, but the caller should surface this (e.g. a toast).
export interface TupletWarning {
  type: "too-many-notes"
  message: string
}

// Key → { actual, normal } per spec §3.5. Keyed by the digit pressed (Alt+<actual>).
// Septuplet's alternate normal:6 (3-beat span) variant is deferred — only normal:4 here.
const TUPLET_RATIOS: Record<number, { actual: number; normal: number }> = {
  2: { actual: 2, normal: 3 },
  3: { actual: 3, normal: 2 },
  4: { actual: 4, normal: 3 },
  5: { actual: 5, normal: 4 },
  6: { actual: 6, normal: 4 },
  7: { actual: 7, normal: 4 },
}

// Reverse of durationTicks(), keyed by tick value at DEFAULT_DIVISION.
const TICKS_TO_DURATION: Record<number, Duration> = Object.fromEntries(
  (Object.keys(DURATION_DENOMINATOR) as Duration[]).map((d) => [durationTicks(d), d]),
)

function ticksToDuration(ticks: number): Duration | null {
  return TICKS_TO_DURATION[ticks] ?? null
}

// The note value implied by a time signature's denominator (the "beat" the apply
// path's beat-multiple check is measured against): x/4 → quarter, x/8 → eighth, etc.
function beatDurationFor(ts: { denominator: number }): Duration | null {
  for (const d of Object.keys(DURATION_DENOMINATOR) as Duration[]) {
    if (DURATION_DENOMINATOR[d] === ts.denominator) return d
  }
  return null
}

export function sameRatio(
  a: { actual: number; normal: number } | undefined | null,
  b: { actual: number; normal: number } | undefined | null,
): boolean {
  return !!a && !!b && a.actual === b.actual && a.normal === b.normal
}

// Walks outward from `index` while neighbors share its tuplet ratio. Null if not tupled at all.
export function locateTupletGroupRange(
  measure: Measure,
  index: number,
): { startIdx: number; endIdx: number; ratio: { actual: number; normal: number } } | null {
  const ratio = measure.notes[index]?.tuplet?.ratio ?? null
  if (!ratio) return null
  let startIdx = index
  let endIdx = index
  while (startIdx > 0 && sameRatio(measure.notes[startIdx - 1]?.tuplet?.ratio, ratio)) startIdx--
  while (endIdx < measure.notes.length - 1 && sameRatio(measure.notes[endIdx + 1]?.tuplet?.ratio, ratio)) endIdx++
  return { startIdx, endIdx, ratio }
}

// Null if the selection spans more than one measure or isn't contiguous within it.
function locateSelectionRange(
  part: Part,
  selection: string[],
): { measureIndex: number; startIdx: number; endIdx: number } | null {
  const selectionSet = new Set(selection)
  for (let measureIndex = 0; measureIndex < part.measures.length; measureIndex++) {
    const measure = part.measures[measureIndex]
    const idxs: number[] = []
    for (let i = 0; i < measure.notes.length; i++) {
      if (selectionSet.has(measure.notes[i].id)) idxs.push(i)
    }
    if (idxs.length === 0) continue
    if (idxs.length !== selectionSet.size) return null // selection spans measures, or dup ids
    const startIdx = Math.min(...idxs)
    const endIdx = Math.max(...idxs)
    if (endIdx - startIdx + 1 !== idxs.length) return null // gaps — not contiguous
    return { measureIndex, startIdx, endIdx }
  }
  return null
}

export function tupletPosition(index: number, count: number): "start" | "middle" | "end" {
  if (index === 0) return "start"
  if (index === count - 1) return "end"
  return "middle"
}

function applyTuplet(
  score: Score,
  part: Part,
  measureIndex: number,
  startIdx: number,
  endIdx: number,
  actual: number,
  ratio: { actual: number; normal: number },
): { score: Score; rejected?: TupletRejectReason; warning?: TupletWarning } {
  const measure = part.measures[measureIndex]
  const rangeNotes = measure.notes.slice(startIdx, endIdx + 1)

  if (rangeNotes.some((n) => n.type === "dot")) return { score, rejected: "invalid-member-shape" }

  const K = rangeNotes.length

  const ts = beatDurationFor(effectiveTimeSignatures(score)[measureIndex] ?? score.timeSignature)
  if (!ts) return { score, rejected: "not-beat-multiple" }
  const beatTicks = durationTicks(ts)

  const selectionTicks = rangeNotes.reduce((sum, n) => sum + durationTicks(n.duration), 0)
  if (selectionTicks % beatTicks !== 0) return { score, rejected: "not-beat-multiple" }

  const memberTicks = selectionTicks / ratio.normal
  const memberDuration = ticksToDuration(memberTicks)
  if (!memberDuration) return { score, rejected: "invalid-member-duration" }

  const voice = rangeNotes[0]?.voice ?? 1
  const members: Note[] = Array.from({ length: actual }, (_, i) => {
    const position = tupletPosition(i, actual)
    if (i < K) {
      const orig = rangeNotes[i]
      return { ...orig, duration: memberDuration, tuplet: { position, ratio } }
    }
    return { ...makeRest(memberDuration, voice), tuplet: { position, ratio } }
  })

  // Members compressed by normal/actual occupy exactly selectionTicks — no rebalance needed.
  const notes = [...measure.notes]
  notes.splice(startIdx, K, ...members)
  const measures = [...part.measures]
  measures[measureIndex] = { ...measure, notes }

  const parts = score.parts.map((p) => (p.id === part.id ? { ...p, measures } : p))
  const warning: TupletWarning | undefined = K > actual
    ? { type: "too-many-notes", message: `Selected ${K} notes for a ${actual}-member tuplet — the extra ${K - actual} were dropped.` }
    : undefined
  return { score: { ...score, parts }, warning }
}

// Every representable duration is a multiple of this, so redistribution always lands cleanly.
const MIN_UNIT_TICKS = durationTicks("thirtysecond")

// Head note plus trailing dot notes when `ticks` isn't itself one representable duration.
function decomposeToPlain(ticks: number, entry: Note, voice: number): Note[] {
  if (entry.type === "rest") return greedyFill(ticks, (d) => makeRest(d, voice))
  return greedyFill(ticks, (d, i) => (i === 0 ? { ...entry, duration: d, tuplet: null } : makeDot(d, voice)))
}

// Can't convert members one-for-one (a compressed duration usually isn't representable), so redistribute evenly.
function untupleGroup(
  score: Score,
  part: Part,
  measureIndex: number,
  startIdx: number,
  endIdx: number,
): { score: Score; rejected?: TupletRejectReason } {
  const measure = part.measures[measureIndex]
  const rangeNotes = measure.notes.slice(startIdx, endIdx + 1)
  const voice = rangeNotes[0]?.voice ?? 1

  const lastNoteIdx = rangeNotes.reduce((last, n, i) => (n.type === "note" ? i : last), -1)
  const keptCount = lastNoteIdx === -1 ? rangeNotes.length : lastNoteIdx + 1
  const keptEntries = rangeNotes.slice(0, keptCount)

  const selectionTicks = rangeNotes.reduce((sum, n) => sum + noteTicks(n), 0)
  const totalUnits = Math.round(selectionTicks / MIN_UNIT_TICKS)
  const baseUnits = Math.floor(totalUnits / keptCount)
  const remainderUnits = totalUnits - baseUnits * keptCount

  const output: Note[] = keptEntries.flatMap((entry, i) => {
    const units = baseUnits + (i === keptCount - 1 ? remainderUnits : 0)
    return decomposeToPlain(units * MIN_UNIT_TICKS, entry, voice)
  })

  const notes = [...measure.notes]
  notes.splice(startIdx, endIdx - startIdx + 1, ...output)
  const measures = [...part.measures]
  measures[measureIndex] = { ...measure, notes }

  const parts = score.parts.map((p) => (p.id === part.id ? { ...p, measures } : p))
  return { score: { ...score, parts } }
}

export function toggleTupletOnSelection(
  score: Score,
  selection: string[],
  partId: string,
  actual: number,
): { score: Score; rejected?: TupletRejectReason; warning?: TupletWarning } {
  const ratio = TUPLET_RATIOS[actual]
  if (!ratio) return { score, rejected: "invalid-member-duration" }

  const part = partById(score, partId)
  if (!part || selection.length === 0) return { score, rejected: "empty-selection" }

  const located = locateSelectionRange(part, selection)
  if (!located) return { score, rejected: "not-contiguous" }
  let { measureIndex, startIdx, endIdx } = located
  const measure = part.measures[measureIndex]

  const rangeSlice = measure.notes.slice(startIdx, endIdx + 1)
  const anyTupled = rangeSlice.some((n) => n.tuplet !== null)
  const seedRatio = measure.notes[startIdx]?.tuplet?.ratio ?? null
  const rangeAllSameGroup = seedRatio !== null && rangeSlice.every((n) => sameRatio(n.tuplet?.ratio, seedRatio))

  // No nesting: touching existing tuplet content is only valid as a whole-group un-tuplet re-apply.
  if (anyTupled && !rangeAllSameGroup) return { score, rejected: "tuplet-nesting" }

  if (rangeAllSameGroup && seedRatio) {
    while (startIdx > 0 && sameRatio(measure.notes[startIdx - 1]?.tuplet?.ratio, seedRatio)) startIdx--
    while (endIdx < measure.notes.length - 1 && sameRatio(measure.notes[endIdx + 1]?.tuplet?.ratio, seedRatio)) endIdx++
    // Un-tuplet by the group's own ratio, not the pressed digit's table ratio, so groups with a
    // non-standard `normal` (e.g. legacy data) stay removable by their own member-count digit.
    if (ratio.actual !== seedRatio.actual) return { score, rejected: "tuplet-nesting" }
    return untupleGroup(score, part, measureIndex, startIdx, endIdx)
  }

  return applyTuplet(score, part, measureIndex, startIdx, endIdx, actual, ratio)
}
