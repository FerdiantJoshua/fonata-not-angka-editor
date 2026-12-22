// Fonata notes of one part → MusicXML note events (spec §4.4.1).
//
// 1. partDivisions        one <divisions> per part (lcm of 120 and every tuplet size).
// 2. buildPartEvents      runs → events: single-dot collapse, tied chains, leading dots
//                         that continue the previous bar, whole-bar rests, tuplets verbatim.
// 3. applyTieTargets      the editor's own tie targets (buildTieTargets) → tie flags.
// 4. assignBeams          beams per beat, computed AFTER collapse.
//
// Everything here is pure. Pitch is NOT resolved here (see pitch.ts and export.ts).
import type { BarlineType, Duration, Note, Part, Score } from "@/src/model"
import { DEFAULT_DIVISION } from "@/src/model"
import {
  CHORD_TICKS_PER_QUARTER,
  activeMidBarBreaks,
  durationTicks,
  expectedMeasureLength,
  gcd,
  lcm,
  noteTicks,
  pickupBeatOffsetTicks,
  effectiveTimeSignatures,
} from "@/src/model/accessors"

export type NoteTypeName = "whole" | "half" | "quarter" | "eighth" | "16th" | "32nd"

const TYPE_NAME: Record<Duration, NoteTypeName> = {
  whole: "whole", half: "half", quarter: "quarter", eighth: "eighth", sixteenth: "16th", thirtysecond: "32nd",
}

// Plain note values in ticks at DEFAULT_DIVISION, longest first.
const NOTE_VALUES: { type: NoteTypeName; ticks: number; canDot: boolean }[] = [
  { type: "whole", ticks: durationTicks("whole"), canDot: true },
  { type: "half", ticks: durationTicks("half"), canDot: true },
  { type: "quarter", ticks: durationTicks("quarter"), canDot: true },
  { type: "eighth", ticks: durationTicks("eighth"), canDot: true },
  { type: "16th", ticks: durationTicks("sixteenth"), canDot: true },
  { type: "32nd", ticks: durationTicks("thirtysecond"), canDot: false },   // a dotted 32nd would need a 64th
]

const BEAM_LEVELS: Partial<Record<NoteTypeName, number>> = { eighth: 1, "16th": 2, "32nd": 3 }
const MAX_BEAM_LEVEL = 3

export type BeamValue = "begin" | "continue" | "end" | "forward hook" | "backward hook"
export interface BeamMark {
  number: number
  value: BeamValue
}

export interface ExportNote {
  kind: "note" | "rest"
  measureRest: boolean          // <rest measure="yes"/>
  head: Note | null             // the Fonata note that supplies pitch, lyrics and the tie target
  source: Note | null           // the note whose articulations this event shows (a rest can carry a fermata)
  startsHead: boolean           // true on the first event of its head (lyrics, articulations, slur start go here)
  type: NoteTypeName | null     // null for a whole-bar rest
  dots: number                  // 0 or 1
  duration: number              // in the part's divisions
  onset: number                 // in the part's divisions, from the measure start
  tuplet: { actual: number; normal: number; position: "start" | "middle" | "end" } | null
  tieStart: boolean
  tieStop: boolean
  beams: BeamMark[]
}

// Bar index → the position (in divisions) of a mid-bar barline that export must write there.
export function middleBarlineOnsets(score: Score, divisions: number): Map<number, { onset: number; barline: BarlineType }> {
  const onsets = new Map<number, { onset: number; barline: BarlineType }>()
  for (const midBarBreak of activeMidBarBreaks(score)) {
    if (midBarBreak.barline === "none") continue
    onsets.set(midBarBreak.measureIndex, { onset: midBarBreak.eighthOffset * (divisions / 2), barline: midBarBreak.barline })
  }
  return onsets
}

export interface PartEvents {
  divisions: number
  measures: ExportNote[][]
  eventsByNoteId: Map<string, ExportNote[]>   // Fonata note id → events of the run holding it, in that measure
  firstEventOfHead: Map<string, ExportNote>
  lastEventOfHead: Map<string, ExportNote>    // follows a sustain across the barline
}

function assertWhole(value: number, what: string): number {
  if (!Number.isInteger(value)) throw new Error(`MusicXML export: ${what} is not a whole number of divisions (${value})`)
  return value
}

// Chord / annotation positions arrive in CHORD_TICKS_PER_QUARTER units.
export function chordUnitsToDivisions(units: number, divisions: number): number {
  return assertWhole((units * divisions) / CHORD_TICKS_PER_QUARTER, "a score-wide position")
}

// <divisions> for a part. `extraPositions` are score-wide positions (chord units) that
// land in this part (the carrier): each one widens divisions until it is whole.
export function partDivisions(part: Part, extraPositions: number[] = []): number {
  let divisions = DEFAULT_DIVISION
  for (const measure of part.measures) {
    for (const note of measure.notes) {
      if (note.tuplet) divisions = lcm(divisions, note.tuplet.ratio.actual)
    }
  }
  for (const position of extraPositions) {
    divisions = lcm(divisions, CHORD_TICKS_PER_QUARTER / gcd(position, CHORD_TICKS_PER_QUARTER))
  }
  return divisions
}

// Total ticks (at DEFAULT_DIVISION) → one note value, or null when no single value fits.
// null means "write a tied chain". Never more than one dot.
export function describeRunTotal(totalTicks: number): { type: NoteTypeName; dots: number } | null {
  for (const value of NOTE_VALUES) if (totalTicks === value.ticks) return { type: value.type, dots: 0 }
  for (const value of NOTE_VALUES) if (value.canDot && totalTicks === value.ticks * 1.5) return { type: value.type, dots: 1 }
  return null
}

// One note value to write, before it becomes an ExportNote.
interface Piece {
  kind: "note" | "rest"
  head: Note | null
  source: Note | null
  startsHead: boolean
  linkToPrevious: boolean   // tie from the previous piece (same head)
  type: NoteTypeName
  dots: number
  duration: number
  tuplet: ExportNote["tuplet"]
}

function tupletInfo(note: Note): ExportNote["tuplet"] {
  if (!note.tuplet) return null
  return { actual: note.tuplet.ratio.actual, normal: note.tuplet.ratio.normal, position: note.tuplet.position }
}

// Pieces for one run: [head, ...dots], or leading dots that continue `carriedHead`.
function piecesForRun(head: Note | null, members: Note[], isContinuation: boolean, divisions: number): Piece[] {
  const scale = divisions / DEFAULT_DIVISION
  const soundingHead = head !== null && head.type === "note" ? head : null

  // Rests, and dots with nothing to continue: each member is its own rest.
  if (soundingHead === null) {
    return members.map((member) => ({
      kind: "rest" as const,
      head: null,
      source: member,
      startsHead: true,
      linkToPrevious: false,
      type: TYPE_NAME[member.duration],
      dots: 0,
      duration: assertWhole(noteTicks(member, divisions), "a rest duration"),
      tuplet: tupletInfo(member),
    }))
  }

  // Tuplet members are written as stored, one event each.
  if (members.some((member) => member.tuplet !== null)) {
    return members.map((member, index) => ({
      kind: "note" as const,
      head: soundingHead,
      source: soundingHead,
      startsHead: !isContinuation && index === 0,
      linkToPrevious: isContinuation || index > 0,
      type: TYPE_NAME[member.duration],
      dots: 0,
      duration: assertWhole(noteTicks(member, divisions), "a tuplet duration"),
      tuplet: tupletInfo(member),
    }))
  }

  const totalTicks = members.reduce((sum, member) => sum + noteTicks(member), 0)
  const single = describeRunTotal(totalTicks)
  if (single) {
    return [{
      kind: "note",
      head: soundingHead,
      source: soundingHead,
      startsHead: !isContinuation,
      linkToPrevious: isContinuation,
      type: single.type,
      dots: single.dots,
      duration: assertWhole(totalTicks * scale, "a run duration"),
      tuplet: null,
    }]
  }

  // No single value fits: tied chain, one note per member.
  return members.map((member, index) => ({
    kind: "note" as const,
    head: soundingHead,
    source: soundingHead,
    startsHead: !isContinuation && index === 0,
    linkToPrevious: isContinuation || index > 0,
    type: TYPE_NAME[member.duration],
    dots: 0,
    duration: assertWhole(noteTicks(member, divisions), "a chain duration"),
    tuplet: null,
  }))
}

// Every note a rest, none in a tuplet → one whole-bar rest.
function isWholeBarRest(notes: Note[]): boolean {
  return notes.length > 0 && notes.every((note) => note.type === "rest" && note.tuplet === null)
}

function newEvent(piece: Piece, onset: number): ExportNote {
  return {
    kind: piece.kind,
    measureRest: false,
    head: piece.head,
    source: piece.source,
    startsHead: piece.startsHead,
    type: piece.type,
    dots: piece.dots,
    duration: piece.duration,
    onset,
    tuplet: piece.tuplet,
    tieStart: false,
    tieStop: false,
    beams: [],
  }
}

export function buildPartEvents(score: Score, part: Part, divisions: number): PartEvents {
  const result: PartEvents = {
    divisions,
    measures: [],
    eventsByNoteId: new Map(),
    firstEventOfHead: new Map(),
    lastEventOfHead: new Map(),
  }
  let carriedHead: Note | null = null     // head still sounding at the end of the previous bar
  let lastEvent: ExportNote | null = null // last event written for the part so far

  const register = (events: ExportNote[], members: Note[]) => {
    for (const member of members) result.eventsByNoteId.set(member.id, events)
    for (const event of events) {
      if (!event.head) continue
      if (!result.firstEventOfHead.has(event.head.id)) result.firstEventOfHead.set(event.head.id, event)
      result.lastEventOfHead.set(event.head.id, event)
    }
  }

  const middleBarlines = middleBarlineOnsets(score, divisions)

  part.measures.forEach((measure, measureIndex) => {
    const notes = measure.notes
    const barlineOnset = middleBarlines.get(measureIndex)?.onset
    const events: ExportNote[] = []
    let cursor = 0

    // A whole-bar rest can't hold a barline inside it, so a bar with one stays as single rests.
    if (notes.length === 0 || (barlineOnset === undefined && isWholeBarRest(notes))) {
      // A bar of rests (or an empty bar): one measure rest, as long as the bar's notes add up to.
      const stored = notes.reduce((sum, note) => sum + noteTicks(note, divisions), 0)
      const expected = expectedMeasureLength(score, measureIndex)
      const duration = assertWhole(
        notes.length > 0 ? stored : (4 * divisions * expected.numerator) / expected.denominator,
        "a measure rest",
      )
      events.push({
        kind: "rest", measureRest: true, head: null, source: null, startsHead: true, type: null, dots: 0,
        duration, onset: 0, tuplet: null, tieStart: false, tieStop: false, beams: [],
      })
      register(events, notes)
      carriedHead = null
      lastEvent = events[0]
      result.measures.push(events)
      return
    }

    let index = 0
    while (index < notes.length) {
      const first = notes[index]
      let end = index + 1
      // A sustain that crosses a mid-bar barline is written as two tied notes.
      let memberEnd = cursor + noteTicks(first, divisions)
      while (end < notes.length && notes[end].type === "dot" && memberEnd !== barlineOnset) {
        memberEnd += noteTicks(notes[end], divisions)
        end++
      }
      const members = notes.slice(index, end)
      index = end

      // A run that starts with a dot has no head of its own: it continues the previous bar's.
      const isContinuation = first.type === "dot"
      const head: Note | null = isContinuation ? carriedHead : first
      const pieces = piecesForRun(head, members, isContinuation && head !== null, divisions)
      const runEvents: ExportNote[] = []
      for (const piece of pieces) {
        const event = newEvent(piece, cursor)
        cursor += piece.duration
        if (piece.linkToPrevious && lastEvent && lastEvent.head === piece.head && piece.head !== null) {
          lastEvent.tieStart = true
          event.tieStop = true
        }
        runEvents.push(event)
        events.push(event)
        lastEvent = event
      }
      register(runEvents, members)
      // What sounds at the end of this run carries into the next bar.
      carriedHead = head !== null && head.type === "note" ? head : null
    }
    result.measures.push(events)
  })

  return result
}

// Editor tie targets → tie flags. Same map the tie renderer uses, so the two never disagree.
// - start: last event of the tied note's sustain (its dots included, across barlines)
// - stop:  first event of the target note
export function applyTieTargets(partEvents: PartEvents, tieTargets: Map<string, string>): void {
  for (const [tiedId, targetId] of tieTargets) {
    const from = partEvents.lastEventOfHead.get(tiedId)
    const to = partEvents.firstEventOfHead.get(targetId)
    if (!from || !to) continue
    from.tieStart = true
    to.tieStop = true
  }
}

// Beams. Beat = quarter in simple time, dotted quarter in compound (same rule as Pass 3).
// A tuplet is one group. A pickup bar counts beats back from its end.
export function assignBeams(events: ExportNote[], beatDivisions: number, beatOffsetDivisions: number): void {
  let group: ExportNote[] = []
  let groupKey = ""
  let tupletSequence = 0

  const flush = () => {
    if (group.length >= 2) applyGroupBeams(group)
    group = []
  }

  for (const event of events) {
    if (event.tuplet?.position === "start") tupletSequence++
    const level = event.kind === "note" && event.type ? (BEAM_LEVELS[event.type] ?? 0) : 0
    if (level === 0) {
      flush()
      groupKey = ""
      continue
    }
    const key = event.tuplet
      ? `tuplet-${tupletSequence}`
      : `beat-${Math.floor((event.onset + beatOffsetDivisions) / beatDivisions)}`
    if (key !== groupKey) {
      flush()
      groupKey = key
    }
    group.push(event)
  }
  flush()
}

function applyGroupBeams(group: ExportNote[]): void {
  const levels = group.map((event) => (event.type ? (BEAM_LEVELS[event.type] ?? 0) : 0))
  for (let level = 1; level <= MAX_BEAM_LEVEL; level++) {
    let start = 0
    while (start < group.length) {
      if (levels[start] < level) { start++; continue }
      let end = start
      while (end + 1 < group.length && levels[end + 1] >= level) end++
      if (start === end) {
        // A secondary beam on one note is a hook, pointing at its neighbour.
        group[start].beams.push({ number: level, value: start === 0 ? "forward hook" : "backward hook" })
      } else {
        for (let position = start; position <= end; position++) {
          const value: BeamValue = position === start ? "begin" : position === end ? "end" : "continue"
          group[position].beams.push({ number: level, value })
        }
      }
      start = end + 1
    }
  }
}

// Beams for every measure of a part.
export function assignPartBeams(score: Score, partEvents: PartEvents): void {
  const timeSignatures = effectiveTimeSignatures(score)
  partEvents.measures.forEach((events, measureIndex) => {
    const timeSignature = timeSignatures[measureIndex]
    const isCompound = timeSignature.numerator % 3 === 0 && timeSignature.numerator > 3
    const beatDivisions = isCompound ? (3 * partEvents.divisions) / 2 : partEvents.divisions
    assignBeams(events, beatDivisions, pickupBeatOffsetTicks(score, measureIndex, partEvents.divisions))
  })
}
