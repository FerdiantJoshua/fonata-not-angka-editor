import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "../accessors/ticks"
import { setChord, clearChordsInRange } from "./chords"
import { insertMeasureAfterCursor, deleteMeasureAtCursor, duplicateMeasure } from "./measure-ops"
import { setMeasureTimeSignatureChange } from "./annotations"
import { setMeasurePartialLength } from "./anacrusis"
import type { ChordSymbol, Score } from "../types"

const QUARTER = CHORD_TICKS_PER_QUARTER

function chord(id: string, measureIndex: number, beat: number, text: string): ChordSymbol {
  return { id, measureIndex, tickOffset: (beat - 1) * QUARTER, text }
}

function scoreWith(chords: ChordSymbol[], measureCount = 8): Score {
  return makeTestScore([makeTestPart("s", "S", measureCount)], { chords })
}

describe("setChord", () => {
  it("creates a chord and touches no part, measure or note", () => {
    const score = scoreWith([])
    const result = setChord(score, 4, 2 * QUARTER, "G7").score
    expect(result.chords).toEqual([{ id: expect.any(String), measureIndex: 4, tickOffset: 55440, text: "G7" }])
    expect(result.parts).toBe(score.parts)
    expect(result.measureProperties).toBe(score.measureProperties)
  })

  it("replaces the text at an occupied position: no second chord", () => {
    const score = scoreWith([chord("c1", 0, 1, "C")])
    const result = setChord(score, 0, 0, "Am").score
    expect(result.chords).toEqual([{ id: "c1", measureIndex: 0, tickOffset: 0, text: "Am" }])
  })

  it("an empty text removes the chord", () => {
    const score = scoreWith([chord("c1", 0, 1, "C"), chord("c2", 0, 2, "F")])
    expect(setChord(score, 0, 0, "").score.chords.map((entry) => entry.id)).toEqual(["c2"])
  })

  it("returns the same score when nothing changes", () => {
    const score = scoreWith([chord("c1", 0, 1, "C")])
    expect(setChord(score, 0, 0, "C").score).toBe(score)
    expect(setChord(score, 0, QUARTER, "").score).toBe(score)
  })

  it("keeps the list in measure-then-tick order", () => {
    const score = scoreWith([chord("c1", 2, 1, "C")])
    const result = setChord(setChord(score, 0, QUARTER, "F").score, 0, 0, "G").score
    expect(result.chords.map((entry) => entry.text)).toEqual(["G", "F", "C"])
  })
})

describe("clearChordsInRange", () => {
  const score = scoreWith([chord("c1", 0, 1, "C"), chord("c2", 0, 3, "F"), chord("c3", 1, 1, "G"), chord("c4", 2, 1, "Am")])

  it("removes every chord between the two ends, both included, in either order", () => {
    const from = { measureIndex: 0, tickOffset: 2 * QUARTER }
    const to = { measureIndex: 1, tickOffset: 0 }
    expect(clearChordsInRange(score, from, to).score.chords.map((entry) => entry.id)).toEqual(["c1", "c4"])
    expect(clearChordsInRange(score, to, from).score.chords.map((entry) => entry.id)).toEqual(["c1", "c4"])
  })

  it("returns the same score when the range holds no chord", () => {
    const empty = { measureIndex: 5, tickOffset: 0 }
    expect(clearChordsInRange(score, empty, empty).score).toBe(score)
  })
})

describe("chords follow measure edits", () => {
  it("inserting a measure shifts later chords (index 6 -> 7 when inserting before index 3)", () => {
    const score = scoreWith([chord("early", 1, 1, "C"), chord("late", 6, 1, "G")])
    const result = insertMeasureAfterCursor(score, { partId: "s", measureIndex: 2, noteIndex: 0 }).score
    expect(result.chords.find((entry) => entry.id === "late")!.measureIndex).toBe(7)
    expect(result.chords.find((entry) => entry.id === "early")!.measureIndex).toBe(1)
  })

  it("deleting a measure removes its chords and moves later ones back", () => {
    const score = scoreWith([chord("a", 2, 1, "C"), chord("b", 2, 3, "F"), chord("c", 5, 1, "G")])
    const result = deleteMeasureAtCursor(score, { partId: "s", measureIndex: 2, noteIndex: 0 }).score
    expect(result.chords).toEqual([{ id: "c", measureIndex: 4, tickOffset: 0, text: "G" }])
  })

  it("duplicating a measure copies its chords to the copy, with new ids", () => {
    const score = scoreWith([chord("a", 2, 1, "C"), chord("b", 2, 3, "F"), chord("c", 3, 1, "G")])
    const result = duplicateMeasure(score, 2).score
    const copies = result.chords.filter((entry) => entry.measureIndex === 3)
    expect(copies.map((entry) => entry.text)).toEqual(["C", "F"])
    expect(copies.every((entry) => entry.id !== "a" && entry.id !== "b")).toBe(true)
    expect(result.chords.filter((entry) => entry.measureIndex === 2).map((entry) => entry.id)).toEqual(["a", "b"])
    expect(result.chords.find((entry) => entry.id === "c")!.measureIndex).toBe(4)
  })

  it("changing a 4/4 measure to 3/4 deletes its beat-4 chord and keeps the others", () => {
    const score = scoreWith([chord("b1", 2, 1, "C"), chord("b3", 2, 3, "F"), chord("b4", 2, 4, "G"), chord("before", 1, 4, "Am")])
    const result = setMeasureTimeSignatureChange(score, 2, { numerator: 3, denominator: 4 }).score
    expect(result.chords.map((entry) => entry.id).sort()).toEqual(["b1", "b3", "before"])
  })

  it("a meter change that drops no chord keeps the chord list object", () => {
    const score = scoreWith([chord("b1", 2, 1, "C")])
    const result = setMeasureTimeSignatureChange(score, 2, { numerator: 3, denominator: 4 }).score
    expect(result.chords).toBe(score.chords)
  })

  it("a partial bar drops the chords at or past its new length", () => {
    const score = scoreWith([chord("b1", 3, 1, "C"), chord("b3", 3, 3, "F"), chord("b4", 3, 4, "G")])
    const result = setMeasurePartialLength(score, 3, { numerator: 2, denominator: 4 })
    expect("rejected" in result).toBe(false)
    expect(result.score.chords.map((entry) => entry.id)).toEqual(["b1"])
  })
})
