import { describe, it, expect } from "vitest"
import type { Note } from "@/src/model"
import { buildCandidateNotes, type RhythmMeasureSpec } from "./rhythm"
import { ReportCollector } from "./report"
import type { ParsedNote } from "./types"

const LETTER: Record<string, string> = { quarter: "q", eighth: "e", sixteenth: "s", thirtysecond: "t", half: "h", whole: "w" }

// "q" = quarter note, ".e" = eighth sustain dot, "rq" = quarter rest. A tuplet note adds "3" etc.
function shape(notes: Note[]): string[] {
  return notes.map((note) => {
    const letter = LETTER[note.duration] + (note.tuplet ? String(note.tuplet.ratio.actual) : "")
    if (note.type === "dot") return `.${letter}`
    if (note.type === "rest") return `r${letter}`
    return `${note.tied ? "~" : ""}${letter}`
  })
}

const TICKS = { whole: 480, half: 240, quarter: 120, eighth: 60, "16th": 30, "32nd": 15, "64th": 7.5 }

function event(start: number, type: keyof typeof TICKS, extra: Partial<ParsedNote> = {}): ParsedNote {
  return {
    kind: "note", measureIndex: 0, staff: 1, voice: 1, startTicks: start, typeTicks: TICKS[type], dots: 0,
    measureRest: false, durationTicks: null, tuplet: null, pitches: [{ step: "G", alter: 0, octave: 4 }],
    tieStart: false, tieStop: false, slurs: [], articulations: [], droppedMarks: 0, lyrics: [], ...extra,
  }
}

const restEvent = (start: number, type: keyof typeof TICKS, extra: Partial<ParsedNote> = {}) =>
  event(start, type, { kind: "rest", pitches: [], ...extra })

function bar(events: ParsedNote[], overrides: Partial<RhythmMeasureSpec> = {}): RhythmMeasureSpec {
  return {
    events, lengthTicks: 480, expectedLength: { numerator: 4, denominator: 4 }, isPickup: false,
    beatTicks: 120, pickupOffsetTicks: 0, ...overrides,
  }
}

function run(specs: RhythmMeasureSpec[], hasPickup = false) {
  const report = new ReportCollector(hasPickup)
  const makeNote = (source: ParsedNote): Note => ({
    id: `n${Math.random()}`, type: "note", degree: 5, octave: 0, accidental: null, duration: "quarter",
    voice: 1, tuplet: null, tied: false, articulations: [...source.articulations],
  })
  const result = buildCandidateNotes(specs, { makeNote, report })
  return { ...result, report: report.lines().map((line) => line.text) }
}

// A bar holding one event, padded with rests so only the event's own notes are compared.
const only = (events: ParsedNote[], overrides: Partial<RhythmMeasureSpec> = {}) =>
  shape(run([bar(events, overrides)]).measures[0])

describe("§4.4.1 import table", () => {
  it("expands a whole and a dotted whole note", () => {
    expect(only([event(0, "whole")])).toEqual(["q", ".q", ".q", ".q"])
    expect(only([event(0, "whole", { dots: 1 })], { lengthTicks: 720 })).toEqual(["q", ".q", ".q", ".q", ".q", ".q"])
  })
  it("expands a half and a dotted half note", () => {
    expect(only([event(0, "half"), restEvent(240, "half")]).slice(0, 2)).toEqual(["q", ".q"])
    expect(only([event(0, "half", { dots: 1 }), restEvent(360, "quarter")]).slice(0, 3)).toEqual(["q", ".q", ".q"])
  })
  it("keeps a quarter, and a dotted quarter becomes a head plus an eighth dot", () => {
    expect(only([event(0, "quarter"), restEvent(120, "half"), restEvent(360, "quarter")])[0]).toBe("q")
    expect(only([event(0, "quarter", { dots: 1 }), restEvent(180, "eighth"), restEvent(240, "half")]).slice(0, 2)).toEqual(["q", ".e"])
  })
  it("halves further for a double dot", () => {
    expect(only([event(0, "quarter", { dots: 2 }), restEvent(210, "16th"), restEvent(240, "half")]).slice(0, 3)).toEqual(["q", ".e", ".s"])
  })
  it("expands rests to quarter rests, never rest plus dot", () => {
    expect(only([restEvent(0, "whole")])).toEqual(["rq", "rq", "rq", "rq"])
    expect(only([restEvent(0, "half"), event(240, "half")]).slice(0, 2)).toEqual(["rq", "rq"])
    expect(only([restEvent(0, "half", { dots: 1 }), event(360, "quarter")]).slice(0, 3)).toEqual(["rq", "rq", "rq"])
  })
  it("a dotted eighth is an eighth and a sixteenth dot", () => {
    expect(only([event(0, "eighth", { dots: 1 }), event(90, "16th"), restEvent(120, "half"), restEvent(360, "quarter")]).slice(0, 3))
      .toEqual(["e", ".s", "s"])
  })
})

describe("bars are filled to their length", () => {
  it("rounds a 64th up to a 32nd and reports it", () => {
    const { measures, report } = run([bar([event(0, "64th"), restEvent(15, "32nd")], { lengthTicks: 30, expectedLength: { numerator: 1, denominator: 16 }, beatTicks: 30 })])
    expect(shape(measures[0])).toEqual(["t", "rt"])
    expect(report).toEqual(["1 note shorter than a 32nd was rounded up to a 32nd, in bar 1"])
  })

  it("makes a rest bar for a voice with no events", () => {
    const { measures } = run([bar([]), bar([event(0, "quarter"), restEvent(120, "half"), restEvent(360, "quarter")])])
    expect(shape(measures[0])).toEqual(["rq", "rq", "rq", "rq"])
    expect(measures).toHaveLength(2)
  })

  it("fills a gap from <forward> with rests", () => {
    expect(only([event(0, "quarter"), event(240, "half")])).toEqual(["q", "rq", "q", ".q"])
  })

  it("fills a pickup bar's missing time at its start", () => {
    const pickup = bar([event(0, "quarter")], { lengthTicks: 240, isPickup: true, expectedLength: { numerator: 1, denominator: 2 }, pickupOffsetTicks: 0 })
    expect(shape(run([pickup]).measures[0])).toEqual(["rq", "q"])
  })

  it("keeps an overfull bar and reports it", () => {
    const events = [0, 120, 240, 360].map((start) => event(start, "quarter"))
    const { measures, report } = run([bar(events, { lengthTicks: 360, expectedLength: { numerator: 3, denominator: 4 } })])
    expect(shape(measures[0])).toEqual(["q", "q", "q", "q"])
    expect(report).toEqual(["1 bar holds more than its length and shows as invalid, in bar 1"])
  })
})

describe("notes are split at beats", () => {
  it("splits a syncopated quarter in 2/4", () => {
    const events = [event(0, "eighth"), event(60, "quarter"), event(180, "eighth")]
    expect(only(events, { lengthTicks: 240, expectedLength: { numerator: 2, denominator: 4 } })).toEqual(["e", "e", ".e", "e"])
  })
  it("splits a whole note in 4/4 into one note per beat", () => {
    expect(only([event(0, "whole")])).toEqual(["q", ".q", ".q", ".q"])
  })
  it("splits a rest that crosses a beat too", () => {
    expect(only([event(0, "eighth"), restEvent(60, "quarter"), event(180, "eighth"), event(240, "half")]).slice(0, 4))
      .toEqual(["e", "re", "re", "e"])
  })
})

describe("ties", () => {
  it("merges a tie inside a bar into a sustain dot", () => {
    const events = [event(0, "quarter", { tieStart: true }), event(120, "eighth", { tieStop: true })]
    const notes = only(events)
    expect(notes.slice(0, 2)).toEqual(["q", ".e"])
    expect(notes.some((entry) => entry.startsWith("~"))).toBe(false)
  })

  it("merges a tie across a barline into a leading dot", () => {
    const first = bar([event(0, "quarter"), event(120, "quarter"), event(240, "quarter"), event(360, "quarter", { tieStart: true })])
    const second = bar([event(0, "quarter", { tieStop: true }), event(120, "quarter"), event(240, "half")])
    const { measures } = run([first, { ...second }])
    expect(shape(measures[0])).toEqual(["q", "q", "q", "q"])
    expect(shape(measures[1])[0]).toBe(".q")
  })

  it("brings back a run Fonata had to tie as the same run", () => {
    const events = [event(0, "quarter", { tieStart: true }), event(120, "16th", { tieStop: true })]
    expect(only(events, { lengthTicks: 150, expectedLength: { numerator: 5, denominator: 16 } }).slice(0, 2)).toEqual(["q", ".s"])
  })

  it("keeps a tie into a triplet as a tie", () => {
    const triplet = (start: number, bracket: "start" | "stop" | null, extra: Partial<ParsedNote> = {}) =>
      event(start, "eighth", { tuplet: { actual: 3, normal: 2, bracket, nested: false }, ...extra })
    const events = [
      event(0, "quarter", { tieStart: true }),
      triplet(120, "start", { tieStop: true }), triplet(160, null), triplet(200, "stop"),
      event(240, "half"),
    ]
    const notes = only(events)
    expect(notes[0]).toBe("~q")
    expect(notes.slice(1, 4)).toEqual(["e3", "e3", "e3"])
  })

  it("keeps a tie when the second note carries a lyric", () => {
    const lyric = { verse: 1, text: "la", syllabic: "single" as const, extend: false }
    const events = [event(0, "quarter", { tieStart: true }), event(120, "quarter", { tieStop: true, lyrics: [lyric] })]
    expect(only(events).slice(0, 2)).toEqual(["~q", "q"])
  })

  it("drops a tie into a different pitch and reports it", () => {
    const other = { step: "A" as const, alter: 0, octave: 4 }
    const { report } = run([bar([event(0, "quarter", { tieStart: true }), event(120, "quarter", { pitches: [other] })])])
    expect(report).toEqual(["1 tie with no matching note after it was dropped, in bar 1"])
  })
})

describe("tuplets", () => {
  const triplet = (start: number, type: keyof typeof TICKS, bracket: "start" | "stop" | null, actual = 3, normal = 2) =>
    event(start, type, { tuplet: { actual, normal, bracket, nested: false } })

  it("imports triplet eighths as one group", () => {
    const { measures } = run([bar([triplet(0, "eighth", "start"), triplet(40, "eighth", null), triplet(80, "eighth", "stop"), event(120, "half"), restEvent(360, "quarter")])])
    expect(measures[0].slice(0, 3).map((note) => note.tuplet?.position)).toEqual(["start", "middle", "end"])
    expect(measures[0][0].tuplet?.ratio).toEqual({ actual: 3, normal: 2 })
  })

  it("keeps a half-note triplet as halves, not dots", () => {
    const { measures } = run([bar([triplet(0, "half", "start"), triplet(160, "half", null), triplet(320, "half", "stop")], { lengthTicks: 480 })])
    expect(shape(measures[0])).toEqual(["h3", "h3", "h3"])
  })

  it("counts the group from its size when brackets are missing", () => {
    const { measures } = run([bar([triplet(0, "eighth", null), triplet(40, "eighth", null), triplet(80, "eighth", null), event(120, "half"), restEvent(360, "quarter")])])
    expect(measures[0].slice(0, 3).map((note) => note.tuplet?.position)).toEqual(["start", "middle", "end"])
  })

  it("reports a ratio Fonata can't hold and imports plain notes", () => {
    const odd = (start: number) => event(start, "16th", { tuplet: { actual: 12, normal: 8, bracket: null, nested: false } })
    const { measures, report } = run([bar([odd(0), restEvent(30, "16th"), restEvent(60, "eighth"), restEvent(120, "half"), restEvent(360, "quarter")])])
    expect(measures[0][0].tuplet).toBeNull()
    expect(report[0]).toBe("1 tuplet Fonata can't hold (ratio or nesting) became plain notes, in bar 1")
  })
})
