// One candidate's timed events → Fonata notes, bar by bar (spec §4.4.1 import rules).
//
// 1. buildRuns      events → runs: type-derived lengths, §4.4.1 expansion, gap and bar-end rest
//                   fill (a pickup bar fills at its start), tuplet positions.
// 2. mergeTies      a tie between equal pitches turns the second note into sustain dots,
//                   across barlines too. Tuplets and notes carrying a lyric, articulation or
//                   slur stay a `tied` note instead.
// 3. emitMeasure    runs → Notes. Each note-plus-sustain run is split at beat boundaries with
//                   splitRunAtBeats, the same helper typing a note uses.
//
// Pitch is not decided here: `makeNote` (from build.ts) turns a source event into a Note.
import type { Duration, Note } from "@/src/model"
import { MAX_TUPLET_ACTUAL, MIN_TUPLET_ACTUAL } from "@/src/model"
import { createMeasure, makeDot, makeRest, splitRunAtBeats, ticksBeforeBoundary } from "@/src/model/accessors"
import { diatonicNumber } from "./pitch"
import type { ReportCollector } from "./report"
import { dotFactor } from "./scan"
import { TICK_EPSILON, type ParsedNote } from "./types"

const SMALLEST_NOTE_TICKS = 15   // a 32nd

const DURATION_BY_TICKS: Record<number, Duration> = {
  480: "whole", 240: "half", 120: "quarter", 60: "eighth", 30: "sixteenth", 15: "thirtysecond",
}

export interface RhythmMeasureSpec {
  events: ParsedNote[]
  lengthTicks: number                                       // expected bar length (the pickup's own length in bar 0)
  expectedLength: { numerator: number; denominator: number }
  isPickup: boolean
  beatTicks: number
  pickupOffsetTicks: number
}

export interface RhythmContext {
  // The Note for a source event: pitch, accidental, divisi, articulations. Duration is set here.
  makeNote: (source: ParsedNote) => Note
  report: ReportCollector
}

export interface RhythmResult {
  measures: Note[][]
  headBySource: Map<ParsedNote, Note>   // the Note an event's slurs, lyrics and directions attach to
}

type TupletPosition = "start" | "middle" | "end"

interface Run {
  source: ParsedNote | null            // null = a rest that fills a gap
  kind: "note" | "rest"
  ticks: number                        // real length
  tuplet: { duration: Duration; actual: number; normal: number; position: TupletPosition } | null
  merged: boolean                      // sustain dots of `root`
  root: Run | null
  tied: boolean
  measureIndex: number
}

function gapRest(ticks: number, measureIndex: number): Run {
  return { source: null, kind: "rest", ticks, tuplet: null, merged: false, root: null, tied: false, measureIndex }
}

// ── 1. Runs ─────────────────────────────────────────────────────────────────

interface EventLength {
  ticks: number
  tuplet: { duration: Duration; actual: number; normal: number } | null
}

function eventLength(event: ParsedNote, spec: RhythmMeasureSpec, report: ReportCollector): EventLength {
  if (event.measureRest || event.typeTicks === null) {
    return { ticks: Math.max(0, spec.lengthTicks - event.startTicks), tuplet: null }
  }
  const { tuplet } = event
  const duration = DURATION_BY_TICKS[event.typeTicks]
  if (tuplet) {
    const valid = !tuplet.nested && duration !== undefined && tuplet.normal >= 1
      && tuplet.actual >= MIN_TUPLET_ACTUAL && tuplet.actual <= MAX_TUPLET_ACTUAL
    if (valid) {
      if (event.dots > 0) report.add("tupletDot", event.measureIndex)
      const ticks = (event.typeTicks * tuplet.normal) / tuplet.actual
      noteDurationMismatch(event, ticks, report)
      return { ticks, tuplet: { duration, actual: tuplet.actual, normal: tuplet.normal } }
    }
    report.add("tupletUnsupported", event.measureIndex)
  }
  const exact = event.typeTicks * dotFactor(event.dots)
  const rounded = Math.max(SMALLEST_NOTE_TICKS, Math.round(exact / SMALLEST_NOTE_TICKS) * SMALLEST_NOTE_TICKS)
  if (Math.abs(rounded - exact) > TICK_EPSILON) report.add("shortNote", event.measureIndex)
  // A tuplet we couldn't keep already has its own line; its <duration> would only repeat it.
  if (!tuplet) noteDurationMismatch(event, exact, report)
  return { ticks: rounded, tuplet: null }
}

// The file's <duration> disagrees with what the written type adds up to: the type wins.
function noteDurationMismatch(event: ParsedNote, typeDerivedTicks: number, report: ReportCollector): void {
  if (event.durationTicks !== null && Math.abs(event.durationTicks - typeDerivedTicks) > 0.5) {
    report.add("durationMismatch", event.measureIndex)
  }
}

function buildRuns(spec: RhythmMeasureSpec, measureIndex: number, report: ReportCollector): Run[] | null {
  const { events } = spec
  if (events.length === 0 || (events.length === 1 && events[0].measureRest)) return null   // a rest bar

  const runs: Run[] = []
  let cursor = 0
  let openGroup: { actual: number; count: number; hadBrackets: boolean } | null = null

  for (const event of events) {
    const length = eventLength(event, spec, report)
    if (event.startTicks > cursor + TICK_EPSILON) {
      const gap = Math.round((event.startTicks - cursor) / SMALLEST_NOTE_TICKS) * SMALLEST_NOTE_TICKS
      if (gap > 0) runs.push(gapRest(gap, measureIndex))
      cursor = event.startTicks
    } else if (event.startTicks < cursor - TICK_EPSILON) {
      report.add("durationMismatch", measureIndex)
    }

    let tuplet: Run["tuplet"] = null
    if (length.tuplet) {
      const bracket = event.tuplet!.bracket
      if (openGroup === null || bracket === "start") {
        openGroup = { actual: length.tuplet.actual, count: 1, hadBrackets: bracket !== null }
        tuplet = { ...length.tuplet, position: "start" }
      } else {
        openGroup.count++
        const closes = bracket === "stop" || (!openGroup.hadBrackets && openGroup.count >= openGroup.actual)
        tuplet = { ...length.tuplet, position: closes ? "end" : "middle" }
        if (closes) openGroup = null
      }
    } else {
      openGroup = null
    }

    runs.push({
      source: event, kind: event.kind, ticks: length.ticks, tuplet, merged: false, root: null, tied: false, measureIndex,
    })
    cursor += length.ticks
  }

  const trailing = spec.lengthTicks - cursor
  if (trailing > TICK_EPSILON) {
    const rounded = Math.round(trailing / SMALLEST_NOTE_TICKS) * SMALLEST_NOTE_TICKS
    // A pickup's beats count from its end, so the missing time goes first.
    if (rounded > 0) {
      if (spec.isPickup) runs.unshift(gapRest(rounded, measureIndex))
      else runs.push(gapRest(rounded, measureIndex))
    }
  } else if (trailing < -TICK_EPSILON) {
    report.add("overfullBar", measureIndex)
  }
  return runs
}

// ── 2. Tie merge ────────────────────────────────────────────────────────────

function samePitches(a: ParsedNote, b: ParsedNote): boolean {
  if (a.pitches.length !== b.pitches.length) return false
  const key = (note: ParsedNote) => note.pitches.map((pitch) => `${diatonicNumber(pitch)}:${pitch.alter}`).sort().join("|")
  return key(a) === key(b)
}

interface PendingTie {
  root: Run
  source: ParsedNote
  measureIndex: number
}

function mergeTies(runsByMeasure: (Run[] | null)[], report: ReportCollector): void {
  let pending: PendingTie | null = null
  runsByMeasure.forEach((runs, measureIndex) => {
    for (const run of runs ?? []) {
      if (pending) {
        const next: ParsedNote | null = run.kind === "note" ? run.source : null
        if (next === null || !samePitches(pending.source, next)) {
          report.add("tieDropped", pending.measureIndex)
        } else if (
          pending.root.tuplet !== null || run.tuplet !== null
          || next.lyrics.length > 0 || next.articulations.length > 0 || next.slurs.length > 0
        ) {
          pending.root.tied = true
        } else {
          run.merged = true
          run.root = pending.root
        }
        pending = null
      }
      if (run.kind === "note" && run.source?.tieStart) {
        pending = { root: run.merged ? run.root! : run, source: run.source, measureIndex }
      }
    }
  })
  const unfinished = pending as PendingTie | null
  if (unfinished) report.add("tieDropped", unfinished.measureIndex)
}

// ── 3. Notes ────────────────────────────────────────────────────────────────

type Segment =
  | { type: "tuplet"; run: Run }
  | { type: "run"; kind: "note" | "rest" | "dot"; ticks: number; source: ParsedNote | null; owner: Run }

function toSegments(runs: Run[]): Segment[] {
  const segments: Segment[] = []
  for (const run of runs) {
    if (run.tuplet && !run.merged) {
      segments.push({ type: "tuplet", run })
      continue
    }
    if (run.merged) {
      const last = segments[segments.length - 1]
      if (last && last.type === "run" && last.kind !== "rest" && last.owner === run.root) {
        last.ticks += run.ticks
      } else {
        segments.push({ type: "run", kind: "dot", ticks: run.ticks, source: null, owner: run.root! })
      }
      continue
    }
    segments.push({ type: "run", kind: run.kind, ticks: run.ticks, source: run.source, owner: run })
  }
  return segments
}

function emitMeasure(
  runs: Run[] | null,
  spec: RhythmMeasureSpec,
  context: RhythmContext,
  headBySource: Map<ParsedNote, Note>,
): Note[] {
  if (runs === null) return createMeasure(spec.expectedLength).notes

  const notes: Note[] = []
  let offset = 0
  for (const segment of toSegments(runs)) {
    if (segment.type === "tuplet") {
      const { run } = segment
      const tuplet = { position: run.tuplet!.position, ratio: { actual: run.tuplet!.actual, normal: run.tuplet!.normal } }
      let note: Note
      if (run.kind === "note" && run.source) {
        note = { ...context.makeNote(run.source), duration: run.tuplet!.duration, tuplet, tied: run.tied }
        headBySource.set(run.source, note)
      } else {
        note = { ...makeRest(run.tuplet!.duration), tuplet, articulations: run.source ? [...run.source.articulations] : [] }
        if (run.source) headBySource.set(run.source, note)
      }
      notes.push(note)
      offset += run.ticks
      continue
    }

    const before = ticksBeforeBoundary(Math.round(offset), spec.beatTicks, spec.pickupOffsetTicks, spec.lengthTicks)
    let pieces: Note[]
    if (segment.kind === "note" && segment.source) {
      const base = { ...context.makeNote(segment.source), tied: segment.owner.tied }
      pieces = splitRunAtBeats(segment.ticks, before, (duration) => ({ ...base, duration }), (duration) => makeDot(duration))
      headBySource.set(segment.source, pieces[0])
    } else if (segment.kind === "rest") {
      const articulations = segment.source ? [...segment.source.articulations] : []
      pieces = splitRunAtBeats(
        segment.ticks, before,
        (duration) => ({ ...makeRest(duration), articulations }),
        (duration) => makeRest(duration),
      )
      if (segment.source) headBySource.set(segment.source, pieces[0])
    } else {
      pieces = splitRunAtBeats(segment.ticks, before, (duration) => makeDot(duration), (duration) => makeDot(duration))
    }
    notes.push(...pieces)
    offset += segment.ticks
  }
  return notes
}

// ── Entry point ─────────────────────────────────────────────────────────────

export function buildCandidateNotes(specs: RhythmMeasureSpec[], context: RhythmContext): RhythmResult {
  const runsByMeasure = specs.map((spec, measureIndex) => buildRuns(spec, measureIndex, context.report))
  mergeTies(runsByMeasure, context.report)

  const headBySource = new Map<ParsedNote, Note>()
  const measures = specs.map((spec, measureIndex) => emitMeasure(runsByMeasure[measureIndex], spec, context, headBySource))

  // A merged note has no Note of its own: whatever points at it points at the head it continues.
  for (const runs of runsByMeasure) {
    for (const run of runs ?? []) {
      if (run.merged && run.source && run.root?.source) {
        const head = headBySource.get(run.root.source)
        if (head) headBySource.set(run.source, head)
      }
    }
  }
  return { measures, headBySource }
}
