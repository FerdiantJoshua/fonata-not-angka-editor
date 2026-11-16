import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "./ticks"
import { chordSlotTicks, soundingNoteAt, noteStartChordTick, measureContentEndChordTick } from "./chords"
import type { Note, Part, Score } from "../types"

const QUARTER = CHORD_TICKS_PER_QUARTER

let nextId = 0
function entry(type: Note["type"], duration: Note["duration"], tuplet: Note["tuplet"] = null): Note {
  nextId += 1
  return {
    id: `n${nextId}`, type, degree: type === "note" ? 1 : null, octave: 0, accidental: null,
    duration, voice: 1, tuplet, tied: false, articulations: [],
  }
}

function partWith(id: string, notes: Note[]): Part {
  const part = makeTestPart(id, id.toUpperCase())
  part.measures[0] = { notes }
  return part
}

const fourQuarters = () => [entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")]

function tupletRun(actual: number, normal: number, duration: Note["duration"]): Note[] {
  return Array.from({ length: actual }, (_, index) =>
    entry("note", duration, { position: index === 0 ? "start" : index === actual - 1 ? "end" : "middle", ratio: { actual, normal } }),
  )
}

describe("chordSlotTicks", () => {
  it("a tick where only a lower part starts a note is a slot", () => {
    const soprano = partWith("s", fourQuarters())
    const alto = partWith("a", [entry("note", "eighth"), entry("note", "eighth"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")])
    const score = makeTestScore([soprano, alto])
    expect(chordSlotTicks(score, 0)).toEqual([0, QUARTER / 2, QUARTER, 2 * QUARTER, 3 * QUARTER])
  })

  it("rests and dots are slots", () => {
    const score = makeTestScore([partWith("s", [entry("note", "quarter"), entry("dot", "quarter"), entry("rest", "quarter"), entry("rest", "quarter")])])
    expect(chordSlotTicks(score, 0)).toEqual([0, QUARTER, 2 * QUARTER, 3 * QUARTER])
  })

  it("a part whose visible flag is off does not count", () => {
    const alto = partWith("a", [entry("note", "eighth"), entry("note", "eighth"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")])
    alto.visible = false
    const score = makeTestScore([partWith("s", fourQuarters()), alto])
    expect(chordSlotTicks(score, 0)).toEqual([0, QUARTER, 2 * QUARTER, 3 * QUARTER])
  })

  it("a tick that holds a chord stays a slot when no note starts there (orphaned chord)", () => {
    const score: Score = makeTestScore([partWith("s", fourQuarters())], {
      chords: [{ id: "c1", measureIndex: 0, tickOffset: QUARTER / 2, text: "F" }],
    })
    expect(chordSlotTicks(score, 0)).toEqual([0, QUARTER / 2, QUARTER, 2 * QUARTER, 3 * QUARTER])
    expect(chordSlotTicks({ ...score, chords: [] }, 0)).toEqual([0, QUARTER, 2 * QUARTER, 3 * QUARTER])
  })

  it("a chord at or past the content end is not a slot", () => {
    const score: Score = makeTestScore([partWith("s", fourQuarters())], {
      chords: [{ id: "c1", measureIndex: 0, tickOffset: 4 * QUARTER, text: "F" }],
    })
    expect(measureContentEndChordTick(score, 0)).toBe(4 * QUARTER)
    expect(chordSlotTicks(score, 0)).toEqual([0, QUARTER, 2 * QUARTER, 3 * QUARTER])
  })

  it("a collapsed measure has no slots", () => {
    const score = makeTestScore([makeTestPart("s", "S", 2)])
    score.measureProperties[0] = { ...score.measureProperties[0], collapsed: true, collapseGroupSize: 1 }
    expect(chordSlotTicks(score, 0)).toEqual([])
    expect(chordSlotTicks(score, 1)).toHaveLength(4)
  })

  it("every septuplet position is a whole number", () => {
    const score = makeTestScore([partWith("s", [...tupletRun(7, 4, "sixteenth"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")])])
    const ticks = chordSlotTicks(score, 0)
    expect(ticks).toHaveLength(10)
    expect(ticks.every(Number.isInteger)).toBe(true)
    expect(ticks.slice(0, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((index) => (index * QUARTER) / 7))
  })

  it("every 11-tuplet position is a whole number", () => {
    const score = makeTestScore([partWith("s", [...tupletRun(11, 8, "thirtysecond"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")])])
    const ticks = chordSlotTicks(score, 0)
    expect(ticks).toHaveLength(14)
    expect(ticks.every(Number.isInteger)).toBe(true)
    expect(ticks[1]).toBe(QUARTER / 11)
    expect(ticks[11]).toBe(QUARTER)
  })
})

describe("soundingNoteAt / noteStartChordTick", () => {
  const soprano = partWith("s", [entry("note", "quarter"), entry("dot", "quarter"), entry("note", "quarter"), entry("note", "quarter")])
  const alto = partWith("a", [entry("note", "eighth"), entry("note", "eighth"), entry("note", "quarter"), entry("note", "quarter"), entry("note", "quarter")])
  const score = makeTestScore([soprano, alto])

  it("returns the entry that starts at or before the tick", () => {
    expect(soundingNoteAt(score, "s", 0, 0)).toBe(0)
    expect(soundingNoteAt(score, "s", 0, QUARTER / 2)).toBe(0)   // alto-only slot: the soprano's note is still held
    expect(soundingNoteAt(score, "s", 0, QUARTER)).toBe(1)
    expect(soundingNoteAt(score, "a", 0, QUARTER / 2)).toBe(1)
    expect(soundingNoteAt(score, "s", 0, 99 * QUARTER)).toBe(3)
  })

  it("is null for a missing part", () => {
    expect(soundingNoteAt(score, "nope", 0, 0)).toBeNull()
  })

  it("noteStartChordTick gives a note's start in the chord unit", () => {
    expect(noteStartChordTick(score, "a", 0, 2)).toBe(QUARTER)
    expect(noteStartChordTick(score, "s", 0, 3)).toBe(3 * QUARTER)
    expect(noteStartChordTick(score, "s", 0, 9)).toBeNull()
  })
})
