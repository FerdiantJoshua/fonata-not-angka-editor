import { describe, it, expect } from "vitest"
import { makeId } from "../accessors/id"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { replaceDurationAtCursor } from "./entry"
import { forceDeleteNoteAtCursor, forceInsertRestAtCursor } from "./force-edit"
import { setMeasurePartialLength } from "./anacrusis"
import type { Note, Duration, Score } from "../types"

const THREE_FOUR = { numerator: 3, denominator: 4 }

function n(duration: Duration, degree = 1): Note {
  return { id: makeId(), type: "note", degree: degree as Note["degree"], octave: 0, accidental: null, duration, voice: 1, tuplet: null, tied: false, articulations: [] }
}

const shape = (score: Score) => score.parts[0].measures.map((m) => m.notes.map((x) => x.type[0] + x.duration[0]).join(" "))

// 3/4: bar 0 = q q e (2.5 beats), bar 1 full, bar 2 = e
function pickupScore(): Score {
  const part = makeTestPart("s", "S", 3, THREE_FOUR)
  part.measures[0].notes = [n("quarter"), n("quarter"), n("eighth")]
  part.measures[1].notes = [n("quarter", 2), n("quarter", 3), n("quarter", 4)]
  part.measures[2].notes = [n("eighth", 5)]
  const score = makeTestScore([part], { timeSignature: THREE_FOUR })
  const properties = score.measureProperties.map((mp, i) =>
    i === 0 ? { ...mp, partialLength: { numerator: 5, denominator: 8 } } : i === 2 ? { ...mp, partialLength: { numerator: 1, denominator: 8 } } : mp,
  )
  return { ...score, measureProperties: properties }
}

describe("entry in a bar with a partial length", () => {
  it("does not let a longer note spill out of the pickup bar", () => {
    const score = pickupScore()
    const result = replaceDurationAtCursor(score, { partId: "s", measureIndex: 0, noteIndex: 2 }, "quarter")
    // Tail would cross the barline: rejected, nothing changes.
    expect(shape(result.score)).toEqual(shape(score))
  })

  it("does not let a longer note spill out of the closing bar", () => {
    const score = pickupScore()
    const result = replaceDurationAtCursor(score, { partId: "s", measureIndex: 2, noteIndex: 0 }, "quarter")
    expect(shape(result.score)).toEqual(shape(score))
  })

  it("still allows an edit that stays inside the pickup bar", () => {
    const score = pickupScore()
    const result = replaceDurationAtCursor(score, { partId: "s", measureIndex: 0, noteIndex: 2 }, "sixteenth")
    expect(shape(result.score)[0]).toBe("nq nq ns rs")
  })
})

describe("force delete / insert (emergency exit)", () => {
  const cursor = (measureIndex: number, noteIndex: number) => ({ partId: "s", measureIndex, noteIndex })

  it("force delete removes the note without leaving a rest, and its lyric with it", () => {
    const score = pickupScore()
    const doomed = score.parts[0].measures[1].notes[1]
    const withLyric = {
      ...score,
      parts: [{ ...score.parts[0], lyricLines: [{ verseNumber: 1, syllables: { [doomed.id]: { text: "la", connector: "none" as const } } }] }],
    }
    const result = forceDeleteNoteAtCursor(withLyric, cursor(1, 1))
    expect(shape(result.score)[1]).toBe("nq nq")
    expect(result.score.parts[0].lyricLines[0].syllables[doomed.id]).toBeUndefined()
    expect(result.newCursor.noteIndex).toBe(1)
  })

  it("force delete keeps a bar's last note", () => {
    const score = pickupScore()
    expect(forceDeleteNoteAtCursor(score, cursor(2, 0)).score).toBe(score)
  })

  it("force insert adds a rest of the given duration before the cursor, without touching the rest of the bar", () => {
    const score = pickupScore()
    const result = forceInsertRestAtCursor(score, cursor(2, 0), "eighth")
    expect(shape(result.score)[2]).toBe("re ne")
    expect(result.newCursor).toEqual(cursor(2, 0))
  })

  it("force insert writes a whole rest as quarter rests", () => {
    const result = forceInsertRestAtCursor(pickupScore(), cursor(1, 0), "whole")
    expect(shape(result.score)[1]).toBe("rq rq rq rq nq nq nq")
  })

  it("force insert only touches the cursor's part", () => {
    const other = makeTestPart("t", "T", 3, THREE_FOUR)
    const base = pickupScore()
    const score = { ...base, parts: [...base.parts, other] }
    const result = forceInsertRestAtCursor(score, cursor(1, 0), "quarter")
    expect(result.score.parts[1]).toBe(other)
  })
})
