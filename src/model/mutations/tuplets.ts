import type { Score, Part, Measure, Note, Duration } from "../types"
import { partById, effectiveTimeSignatures } from "../accessors/access"
import { durationTicks, noteTicks, DURATION_DENOMINATOR } from "../accessors/ticks"
import { makeDot, makeRest, greedyFill } from "../accessors/note-factory"

// ── Tuplet toggle (post-M7.5-fix rework, spec §3.4.1 + §3.5) ─────────────────
// Selection-first Alt+2–Alt+7: converts a contiguous run of *any* number of notes
// and/or rests (never dots) into a tuplet, or — on same-ratio re-application over an
// existing group — un-tuplets it back. Single measure, single part/voice only; no
// tuplet-inside-tuplet nesting.
//
// Apply model: the selection's total (untupled) duration must be an exact multiple of
// one beat in the effective time signature (beat = the note value implied by the
// denominator: quarter for x/4, eighth for x/8, etc). That total, divided by the
// pressed ratio's `normal`, must land exactly on one of the six representable
// durations — that becomes every member's duration. The selected entries (however
// many there are, up to `ratio.actual`) become the first that-many tuplet members
// verbatim (pitch/rest preserved, duration + tuplet reassigned); any remaining members
// (when the selection has fewer than `ratio.actual` entries) are freshly created rests.
// Selecting more than `ratio.actual` entries still succeeds — the first `actual` become
// the group, the rest are discarded — but surfaces a non-blocking `warning` (the caller
// should toast it) since those extra entries' content is silently dropped. Because
// `actual` members compressed by `ratio.normal/ratio.actual` occupy exactly the
// selection's original total ticks by construction, no surrounding rest-fill/consume
// is ever needed on apply.
//
// Un-tuplet model: re-applying the same ratio over an existing group reverses it. The
// group's total real duration (a whole-beat multiple, preserved exactly since apply) is
// redistributed across its "real" members — everything up to and including the last
// `type:"note"` member, or the whole group if it's all rests — in equal shares (any
// remainder going to the last member), each expressed in plain notation via a head note
// plus trailing sustain-continuation "dot" notes where the share isn't itself one
// representable duration. This never loses or gains ticks, unlike naively stripping the
// tuplet flag while keeping each member's already-compressed written duration.

export type TupletRejectReason =
  | "empty-selection"
  | "not-contiguous"
  | "invalid-member-shape"
  | "tuplet-nesting"
  | "not-beat-multiple"
  | "invalid-member-duration"

// Non-blocking: the mutation still succeeds, but the caller should surface this (e.g. a
// toast) since it silently altered content beyond what was strictly requested.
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

// Reverse of durationTicks(): the six representable durations, keyed by their exact
// tick value at DEFAULT_DIVISION. Used to map a computed member-tick-length back to a
// concrete Duration — apply rejects ("invalid-member-duration") when there is no exact
// match, since a tuplet's members must all share one representable written duration.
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

// Locates the contiguous run of measure.notes sharing the same tuplet ratio as the note
// at `index` (walking outward while neighbors match). Returns null if that note isn't
// part of a tuplet at all. Shared by note-entry (which treats an existing tuplet group
// as its own bounded "mini measure" to insert/consume within — see entry.ts).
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

// Locates the single measure + contiguous note-index range covering every id in
// `selection`. Returns null if the selection spans more than one measure, references
// missing notes, or is not contiguous within that measure.
function locateSelectionRange(
  part: Part,
  selection: string[],
): { measureIndex: number; startIdx: number; endIdx: number } | null {
  const selectionSet = new Set(selection)
  for (const measure of part.measures) {
    const idxs: number[] = []
    for (let i = 0; i < measure.notes.length; i++) {
      if (selectionSet.has(measure.notes[i].id)) idxs.push(i)
    }
    if (idxs.length === 0) continue
    if (idxs.length !== selectionSet.size) return null // selection spans measures, or dup ids
    const startIdx = Math.min(...idxs)
    const endIdx = Math.max(...idxs)
    if (endIdx - startIdx + 1 !== idxs.length) return null // gaps — not contiguous
    return { measureIndex: measure.index, startIdx, endIdx }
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

  // By construction, actual members at memberDuration compressed by normal/actual
  // occupy exactly `selectionTicks` of real time — no surrounding rebalance needed,
  // even when K > actual (the discarded entries' ticks are still absorbed into the
  // group's total; only their pitch/rest identity is lost — see the warning below).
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

// Smallest representable tick unit (thirtysecond note) — every representable duration
// and every valid tuplet-group total (a whole number of beats) is an exact multiple of
// this, so redistributing a group's total across output notes in units of this size
// always lands on decomposable boundaries (see decomposeToPlain).
const MIN_UNIT_TICKS = durationTicks("thirtysecond")

// Expresses `ticks` (already a multiple of MIN_UNIT_TICKS) as plain, non-tuplet notes
// carrying `entry`'s pitch/rest identity: a rest becomes one or more independent plain
// rests; a note becomes a head note plus trailing "dot" sustain-continuation notes when
// `ticks` isn't itself one representable duration (mirrors the existing half/whole →
// quarter-plus-dots convention, generalized to any tick total).
function decomposeToPlain(ticks: number, entry: Note, voice: number): Note[] {
  if (entry.type === "rest") return greedyFill(ticks, (d) => makeRest(d, voice))
  return greedyFill(ticks, (d, i) => (i === 0 ? { ...entry, duration: d, tuplet: null } : makeDot(d, voice)))
}

// Re-applying a ratio over an existing group un-tuplets it. A tuplet member's own
// written duration, once compressed by the ratio, generally isn't a representable plain
// duration on its own (that's the entire reason tuplets exist) — so un-tupling can't
// convert members one-for-one. Instead the group's total real duration (always an exact
// whole-beat-multiple of ticks, by the apply-time invariant) is redistributed across the
// "real" members — trailing auto-generated rest padding (everything after the last
// `type:"note"` member; there is nothing else to reclaim it from if the whole group is
// rests) is folded back in rather than discarded, so un-tupling never loses or gains
// ticks. Each real member gets an equal share (in MIN_UNIT_TICKS units), with any
// leftover unit going to the last member, then each share is decomposed into plain
// notation via decomposeToPlain.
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

  // No tuplet-inside-tuplet nesting: a selection that touches existing tuplet content
  // is only ever valid when it's the WHOLE of one uniform group, re-applying that exact
  // same ratio (un-tuplet). Any other overlap — partial, mixed groups, or a different
  // ratio — is rejected outright.
  if (anyTupled && !rangeAllSameGroup) return { score, rejected: "tuplet-nesting" }

  if (rangeAllSameGroup && seedRatio) {
    while (startIdx > 0 && sameRatio(measure.notes[startIdx - 1]?.tuplet?.ratio, seedRatio)) startIdx--
    while (endIdx < measure.notes.length - 1 && sameRatio(measure.notes[endIdx + 1]?.tuplet?.ratio, seedRatio)) endIdx++
    // Un-tuplet by the GROUP's own ratio, not the pressed digit's table ratio: only the
    // member count (ratio.actual) needs to match what's on-screen — a group whose
    // `normal` doesn't match any current TUPLET_RATIOS entry (e.g. the deferred
    // normal:6 septuplet variant, or any other externally-authored/legacy data) must
    // still be removable by pressing its own member-count digit, not permanently stuck.
    if (ratio.actual !== seedRatio.actual) return { score, rejected: "tuplet-nesting" }
    return untupleGroup(score, part, measureIndex, startIdx, endIdx)
  }

  return applyTuplet(score, part, measureIndex, startIdx, endIdx, actual, ratio)
}
