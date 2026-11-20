// Pins what typing a note does when it runs across a beat. The import reuses the same split
// (splitRunAtBeats), so these outputs must not change.
import { describe, it, expect } from "vitest"
import { makeTestScore, makeTestPart } from "../test-helpers"
import { insertNoteAtCursor } from "./entry"
import { setAnacrusis } from "./anacrusis"
import type { Duration, Score } from "../types"

const SHAPE_LABEL: Record<string, string> = { quarter: "q", eighth: "e", sixteenth: "s", thirtysecond: "t" }

// note = degree + duration letter ("5q"), dot = "." + letter, rest = "r" + letter
function shape(score: Score, measureIndex = 0): string[] {
  return score.parts[0].measures[measureIndex].notes.map((note) => {
    const duration = SHAPE_LABEL[note.duration] ?? note.duration
    if (note.type === "dot") return `.${duration}`
    if (note.type === "rest") return `r${duration}`
    return `${note.degree}${duration}`
  })
}

function scoreWith(numerator: number, denominator: number, measureCount = 1): Score {
  const part = makeTestPart("p", "S", measureCount, { numerator, denominator })
  return makeTestScore([part], { timeSignature: { numerator, denominator } })
}

function typeNote(score: Score, noteIndex: number, duration: Duration, measureIndex = 0): Score {
  return insertNoteAtCursor(score, { partId: "p", measureIndex, noteIndex }, { degree: 5, duration, octave: 0 }).score
}

describe("beat crossing when typing a note", () => {
  it("splits a quarter that starts on an off-beat eighth in 2/4", () => {
    let score = scoreWith(2, 4)
    score = typeNote(score, 0, "eighth")
    score = typeNote(score, 1, "quarter")
    expect(shape(score).slice(0, 3)).toEqual(["5e", "5e", ".e"])
  })

  it("types a whole note in 4/4 as a quarter and three quarter dots", () => {
    const score = typeNote(scoreWith(4, 4), 0, "whole")
    expect(shape(score)).toEqual(["5q", ".q", ".q", ".q"])
  })

  it("counts beats from the bar's end in a pickup bar", () => {
    const base = scoreWith(3, 4, 2)
    const withPickup = setAnacrusis(base, { numerator: 3, denominator: 8 })
    if ("rejected" in withPickup) throw new Error(withPickup.detail)
    const score = typeNote(withPickup.score, 0, "quarter")
    // 3/8 pickup in 3/4: the bar starts half a beat into a beat, so a quarter crosses at the eighth.
    expect(shape(score).slice(0, 2)).toEqual(["5e", ".e"])
  })
})
