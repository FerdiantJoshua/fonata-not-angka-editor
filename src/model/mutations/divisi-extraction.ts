import type { Score, Part, Note, DivisiPitch, Duration } from "../types"
import { DEFAULT_DIVISION } from "../constants"
import { makeId } from "../accessors/id"
import { makeRest, greedyFill, ticksBeforeBoundary } from "../accessors/note-factory"
import {
  partById, expectedMeasureLength, effectiveTimeSignatures, pickupBeatOffsetTicks, displayBarNumber,
} from "../accessors/access"
import { buildTieTargets } from "../accessors/ties"
import {
  FINE_TICKS_PER_QUARTER, measureStartTicks, flattenTimed, restLikeFlags, lastSustainIndex,
  extractedPartName, type TimedNote, type DivisiTarget,
} from "../accessors/divisi-split"
import { insertPartAt } from "./parts"

// Extract divisi (spec §3.14): moves the last voice line of each split note in one part
// to another part (or a new part right after it), as that part's own pitch.
//
// How it works:
// 1. Collect units: a split note + its sustain dots (may cross a barline). With copyUnisons,
//    an unsplit note in a rest-to-rest phrase that has a split note is a unit too.
// 2. Widen units inside a tuplet to the whole tuplet group; overlapping units merge into one region.
// 3. Per region, check the target is silent over every tick, then rewrite that stretch
//    of the target: rests before, the copied rhythm, rests after.
// 4. Drop the moved line from the source, then set ties on the copies.
//
// One function does the preview and the apply, so the two can never disagree.

export interface DivisiExtractionOptions {
  sourcePartId: string
  target: DivisiTarget
  // Inclusive measure indices. Absent = the whole part.
  measureRange?: { start: number; end: number }
  copyUnisons: boolean
}

export interface DivisiExtractionResult {
  // Same object as the input when nothing moved (and no part was created).
  score: Score
  splitCount: number
  unisonCount: number
  // Split pitches left on the source because the target was busy. Skipped unisons aren't counted.
  skippedCount: number
  // Display bar numbers of the first skipped split pitches, at most SKIPPED_BARS_SHOWN.
  skippedBars: number[]
  // The part written to; null when nothing moved.
  targetPartId: string | null
  targetName: string
}

// How many skipped bar numbers the preview and the toast list.
export const SKIPPED_BARS_SHOWN = 5

type UnitKind = "split" | "unison"

interface Unit {
  kind: UnitKind
  hostIndex: number        // index in the source's flat list
  lastIndex: number        // last sustain dot of the host
  pitch: DivisiPitch       // what the target gets
}

interface Region {
  first: number            // flat indices, inclusive
  last: number
  units: Unit[]
}

// Ticks of the FINE grid in one 32nd note: the smallest gap a rest fill can cover.
const FINE_TICKS_PER_THIRTYSECOND = FINE_TICKS_PER_QUARTER / 8

function toDefaultTicks(fineTicks: number): number {
  return (fineTicks * DEFAULT_DIVISION) / FINE_TICKS_PER_QUARTER
}

function samePitch(a: DivisiPitch, b: DivisiPitch): boolean {
  return a.degree === b.degree && a.octave === b.octave && a.accidental === b.accidental
}

function hostPitch(note: Note): DivisiPitch | null {
  if (note.type !== "note" || note.degree === null) return null
  return { degree: note.degree, octave: note.octave, accidental: note.accidental }
}

// ── Step 1: units ────────────────────────────────────────────────────────────

function collectUnits(flat: TimedNote[], options: DivisiExtractionOptions): Unit[] {
  const inScope = (measureIndex: number) =>
    !options.measureRange || (measureIndex >= options.measureRange.start && measureIndex <= options.measureRange.end)

  // Phrase = run between rests, across barlines. A phrase "has a split" when any in-scope note in it is split.
  const phraseOf: number[] = []
  const phraseHasSplit: boolean[] = []
  let phrase = 0
  phraseHasSplit[0] = false
  flat.forEach((item) => {
    if (item.note.type === "rest") {
      phrase++
      phraseHasSplit[phrase] = false
    }
    phraseOf.push(phrase)
    if (item.note.type === "note" && item.note.divisi?.length && inScope(item.measureIndex)) phraseHasSplit[phrase] = true
  })

  const units: Unit[] = []
  flat.forEach((item, index) => {
    const note = item.note
    if (note.type !== "note" || !inScope(item.measureIndex)) return
    const lastIndex = lastSustainIndex(flat, index)
    if (note.divisi?.length) {
      units.push({ kind: "split", hostIndex: index, lastIndex, pitch: note.divisi[note.divisi.length - 1] })
      return
    }
    const pitch = hostPitch(note)
    if (options.copyUnisons && pitch && phraseHasSplit[phraseOf[index]]) {
      units.push({ kind: "unison", hostIndex: index, lastIndex, pitch })
    }
  })
  return units
}

// ── Step 2: regions ──────────────────────────────────────────────────────────

// Widens [first, last] so it never cuts a tuplet group (groups run from position "start" to "end").
function widenToTupletGroups(flat: TimedNote[], first: number, last: number): { first: number; last: number } {
  let from = first
  let to = last
  while (flat[from].note.tuplet && flat[from].note.tuplet!.position !== "start" && from > 0 && flat[from - 1].note.tuplet) from--
  while (flat[to].note.tuplet && flat[to].note.tuplet!.position !== "end" && to + 1 < flat.length && flat[to + 1].note.tuplet) to++
  return { first: from, last: to }
}

function buildRegions(flat: TimedNote[], units: Unit[]): Region[] {
  const regions: Region[] = []
  for (const unit of units) {
    const { first, last } = widenToTupletGroups(flat, unit.hostIndex, unit.lastIndex)
    const previous = regions[regions.length - 1]
    if (previous && first <= previous.last) {
      previous.last = Math.max(previous.last, last)
      previous.units.push(unit)
    } else {
      regions.push({ first, last, units: [unit] })
    }
  }
  return regions
}

// ── Step 3: writing the target ───────────────────────────────────────────────

// Plain rests filling `fineTicks` from `fineOffset` (relative to the bar), split at every beat
// the way typing places them. Null when the gap can't be written without a tuplet.
function restFill(score: Score, measureIndex: number, fineOffset: number, fineTicks: number): Note[] | null {
  if (fineTicks === 0) return []
  if (fineTicks % FINE_TICKS_PER_THIRTYSECOND !== 0 || fineOffset % FINE_TICKS_PER_THIRTYSECOND !== 0) return null
  const meter = effectiveTimeSignatures(score)[measureIndex]
  const length = expectedMeasureLength(score, measureIndex)
  const beatTicks = (4 * DEFAULT_DIVISION) / meter.denominator
  const barTicks = (4 * DEFAULT_DIVISION * length.numerator) / length.denominator
  const pickupOffset = pickupBeatOffsetTicks(score, measureIndex)
  const rests: Note[] = []
  let offset = toDefaultTicks(fineOffset)
  let remaining = toDefaultTicks(fineTicks)
  while (remaining > 0) {
    const chunk = Math.min(remaining, ticksBeforeBoundary(offset, beatTicks, pickupOffset, barTicks))
    rests.push(...greedyFill(chunk, (duration: Duration) => makeRest(duration)))
    offset += chunk
    remaining -= chunk
  }
  return rests
}

// What the target gets for one source note of a region.
function copyOf(item: TimedNote, unitByHost: Map<number, Unit>, hostOfDot: Map<number, number>, index: number): Note {
  const source = item.note
  const unit = unitByHost.get(index)
  if (unit) {
    return {
      id: makeId(), type: "note", degree: unit.pitch.degree, octave: unit.pitch.octave, accidental: unit.pitch.accidental,
      duration: source.duration, voice: 1, tuplet: source.tuplet, tied: false, articulations: [...source.articulations],
    }
  }
  if (source.type === "dot" && hostOfDot.has(index)) {
    return { ...makeRest(source.duration), type: "dot", tuplet: source.tuplet }
  }
  return { ...makeRest(source.duration), tuplet: source.tuplet }
}

interface SegmentPlan {
  measureIndex: number
  replaceFrom: number      // note index in the target bar, inclusive
  replaceTo: number        // exclusive
  notes: Note[]
  removedIds: string[]
}

// Plans the target rewrite for one bar of a region. Null when the target isn't free there.
function planSegment(
  score: Score,
  measureStart: number,
  targetFlat: TimedNote[],
  targetRestLike: boolean[],
  measureIndex: number,
  spanStart: number,
  spanEnd: number,
  copies: Note[],
): SegmentPlan | null {
  const inBar: number[] = []
  targetFlat.forEach((item, flatIndex) => {
    if (item.measureIndex === measureIndex && item.end > spanStart && item.start < spanEnd) inBar.push(flatIndex)
  })
  if (inBar.length === 0) return null   // the target bar is shorter than the source: not free
  const widened = widenToTupletGroups(targetFlat, inBar[0], inBar[inBar.length - 1])
  if (targetFlat[widened.first].measureIndex !== measureIndex || targetFlat[widened.last].measureIndex !== measureIndex) return null
  for (let i = widened.first; i <= widened.last; i++) if (!targetRestLike[i]) return null

  const replaceStart = targetFlat[widened.first].start
  const replaceEnd = targetFlat[widened.last].end
  if (replaceStart > spanStart || replaceEnd < spanEnd) return null
  const before = restFill(score, measureIndex, replaceStart - measureStart, spanStart - replaceStart)
  const after = restFill(score, measureIndex, spanEnd - measureStart, replaceEnd - spanEnd)
  if (!before || !after) return null

  const removedIds: string[] = []
  for (let i = widened.first; i <= widened.last; i++) removedIds.push(targetFlat[i].note.id)
  return {
    measureIndex,
    replaceFrom: targetFlat[widened.first].noteIndex,
    replaceTo: targetFlat[widened.last].noteIndex + 1,
    notes: [...before, ...copies, ...after],
    removedIds,
  }
}

function withPartMeasures(score: Score, partId: string, update: (part: Part) => Part): Score {
  return { ...score, parts: score.parts.map((part) => (part.id === partId ? update(part) : part)) }
}

// A target dot right after a rewrite used to sustain a rest. If the rewrite now ends on a
// pitch, that dot would sustain the pitch instead, so it becomes a rest.
function restoreSilenceAfter(part: Part, measureIndex: number, noteIndex: number): Part {
  let nextMeasure = measureIndex
  let nextNote = noteIndex
  if (nextNote >= part.measures[nextMeasure].notes.length) {
    nextMeasure++
    nextNote = 0
  }
  const next = part.measures[nextMeasure]?.notes[nextNote]
  if (!next || next.type !== "dot") return part
  const previousMeasure = noteIndex === 0 ? measureIndex - 1 : measureIndex
  const previous = part.measures[measureIndex].notes[noteIndex - 1] ?? part.measures[previousMeasure]?.notes.at(-1)
  if (!previous || previous.type === "rest") return part
  return {
    ...part,
    measures: part.measures.map((measure, index) =>
      index !== nextMeasure ? measure : {
        ...measure,
        notes: measure.notes.map((note, i) => (i === nextNote ? { ...note, type: "rest" as const } : note)),
      }
    ),
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

export function planDivisiExtraction(score: Score, options: DivisiExtractionOptions): DivisiExtractionResult {
  const source = partById(score, options.sourcePartId)
  const empty: DivisiExtractionResult = {
    score, splitCount: 0, unisonCount: 0, skippedCount: 0, skippedBars: [], targetPartId: null, targetName: "",
  }
  if (!source) return empty

  // A new part is created first and extracted into like any other part.
  let workScore = score
  let targetPartId: string
  if (options.target.kind === "new") {
    const sourceIndex = score.parts.findIndex((part) => part.id === source.id)
    const created = insertPartAt(score, sourceIndex + 1, {
      name: extractedPartName(score, source.id),
      color: source.color,
      visible: source.visible,
      hideEmptyVerses: source.hideEmptyVerses ?? false,
      hideWhenEmpty: source.hideWhenEmpty,
    })
    workScore = created.score
    targetPartId = created.newPartId
  } else {
    targetPartId = options.target.partId
    if (targetPartId === source.id || !partById(score, targetPartId)) return empty
  }
  const targetName = partById(workScore, targetPartId)!.name

  const starts = measureStartTicks(workScore)
  const sourceFlat = flattenTimed(source, starts)
  const units = collectUnits(sourceFlat, options)
  const regions = buildRegions(sourceFlat, units)

  const movedHosts = new Map<string, { copyId: string; pitch: DivisiPitch; kind: UnitKind }>()
  const removedTargetIds = new Map<string, string>()   // removed target note id → note now at its start
  let splitCount = 0
  let unisonCount = 0
  let skippedCount = 0
  const skippedBars: number[] = []

  for (const region of regions) {
    const target = partById(workScore, targetPartId)!
    const targetFlat = flattenTimed(target, starts)
    const targetRestLike = restLikeFlags(targetFlat)

    const unitByHost = new Map(region.units.map((unit) => [unit.hostIndex, unit]))
    const hostOfDot = new Map<number, number>()
    for (const unit of region.units) for (let i = unit.hostIndex + 1; i <= unit.lastIndex; i++) hostOfDot.set(i, unit.hostIndex)

    // One segment per bar the region touches.
    const segments: SegmentPlan[] = []
    const copyIdsByHost = new Map<number, string>()
    let fits = true
    for (let i = region.first; i <= region.last && fits; ) {
      const measureIndex = sourceFlat[i].measureIndex
      let j = i
      while (j + 1 <= region.last && sourceFlat[j + 1].measureIndex === measureIndex) j++
      const copies: Note[] = []
      for (let k = i; k <= j; k++) {
        const copy = copyOf(sourceFlat[k], unitByHost, hostOfDot, k)
        if (unitByHost.has(k)) copyIdsByHost.set(k, copy.id)
        copies.push(copy)
      }
      const segment = planSegment(
        workScore, starts[measureIndex], targetFlat, targetRestLike,
        measureIndex, sourceFlat[i].start, sourceFlat[j].end, copies,
      )
      if (!segment) fits = false
      else segments.push(segment)
      i = j + 1
    }

    if (!fits) {
      // Only split pitches count as skipped: they stay stacked on the source. A skipped
      // unison loses nothing (the source keeps its note), so it isn't reported.
      for (const unit of region.units) {
        if (unit.kind !== "split") continue
        skippedCount++
        const bar = displayBarNumber(workScore, sourceFlat[unit.hostIndex].measureIndex)
        if (skippedBars.length < SKIPPED_BARS_SHOWN && !skippedBars.includes(bar)) skippedBars.push(bar)
      }
      continue
    }

    // Write the segments, then guard the note after the region.
    let lastSegment: SegmentPlan | null = null
    workScore = withPartMeasures(workScore, targetPartId, (part) => {
      let updated: Part = {
        ...part,
        measures: part.measures.map((measure, measureIndex) => {
          const segment = segments.find((s) => s.measureIndex === measureIndex)
          if (!segment) return measure
          return { ...measure, notes: [...measure.notes.slice(0, segment.replaceFrom), ...segment.notes, ...measure.notes.slice(segment.replaceTo)] }
        }),
      }
      lastSegment = segments[segments.length - 1]
      updated = restoreSilenceAfter(updated, lastSegment.measureIndex, lastSegment.replaceFrom + lastSegment.notes.length)
      return updated
    })

    // Anchors on removed target notes move to the new note at the same bar and start.
    for (const segment of segments) {
      const firstNewId = segment.notes[0]?.id
      for (const id of segment.removedIds) if (firstNewId) removedTargetIds.set(id, firstNewId)
    }

    for (const unit of region.units) {
      const copyId = copyIdsByHost.get(unit.hostIndex)!
      movedHosts.set(sourceFlat[unit.hostIndex].note.id, { copyId, pitch: unit.pitch, kind: unit.kind })
      if (unit.kind === "split") splitCount++
      else unisonCount++
    }
  }

  if (movedHosts.size === 0) {
    return { score, splitCount: 0, unisonCount: 0, skippedCount, skippedBars, targetPartId: null, targetName }
  }

  // Step 4a: drop the moved line from the source's split notes.
  workScore = withPartMeasures(workScore, source.id, (part) => ({
    ...part,
    measures: part.measures.map((measure) => ({
      ...measure,
      notes: measure.notes.map((note) => {
        if (movedHosts.get(note.id)?.kind !== "split" || !note.divisi) return note
        const divisi = note.divisi.slice(0, -1)
        if (divisi.length > 0) return { ...note, divisi }
        const { divisi: _divisi, ...unsplit } = note
        return unsplit
      }),
    })),
  }))

  // Step 4b: a copy is tied only when its source's tie target also moved with the same pitch.
  const tieTargets = buildTieTargets(score)
  const tiedCopies = new Set<string>()
  for (const item of sourceFlat) {
    const moved = movedHosts.get(item.note.id)
    if (!moved || !item.note.tied) continue
    const targetHostId = tieTargets.get(item.note.id)
    const next = targetHostId ? movedHosts.get(targetHostId) : undefined
    if (next && samePitch(moved.pitch, next.pitch)) tiedCopies.add(moved.copyId)
  }
  if (tiedCopies.size > 0) {
    workScore = withPartMeasures(workScore, targetPartId, (part) => ({
      ...part,
      measures: part.measures.map((measure) => ({
        ...measure,
        notes: measure.notes.map((note) => (tiedCopies.has(note.id) ? { ...note, tied: true } : note)),
      })),
    }))
  }

  // Step 4c: references to removed target notes. Annotations and slurs move to the new note;
  // syllables on removed notes (rests) are dropped.
  if (removedTargetIds.size > 0) {
    const remap = (id: string | null) => (id !== null ? removedTargetIds.get(id) ?? id : id)
    workScore = {
      ...workScore,
      annotations: workScore.annotations.map((annotation) =>
        annotation.partId !== targetPartId ? annotation : { ...annotation, noteId: remap(annotation.noteId), endNoteId: remap(annotation.endNoteId) }
      ),
      slurs: workScore.slurs.map((slur) =>
        slur.partId !== targetPartId ? slur : { ...slur, startNoteId: remap(slur.startNoteId)!, endNoteId: remap(slur.endNoteId)! }
      ),
    }
    workScore = withPartMeasures(workScore, targetPartId, (part) => ({
      ...part,
      lyricLines: part.lyricLines.map((line) => ({
        ...line,
        syllables: Object.fromEntries(Object.entries(line.syllables).filter(([noteId]) => !removedTargetIds.has(noteId))),
      })),
    }))
  }

  return { score: workScore, splitCount, unisonCount, skippedCount, skippedBars, targetPartId, targetName }
}
