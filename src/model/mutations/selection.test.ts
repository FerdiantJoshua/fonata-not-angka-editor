import { describe, it, expect } from "vitest"
import { makeTestScore } from "../test-helpers"
import { setSlurDirection } from "./selection"
import type { Score, Part, Note, Slur } from "../types"

function makeNote(id: string, degree: 1 | 2 | 3 | 4 | 5 | 6 | 7): Note {
  return {
    id,
    type: "note",
    degree,
    octave: 0,
    accidental: null,
    duration: "quarter",
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

function makeScore(notes: Note[], slurs: Slur[]): Score {
  const part: Part = {
    id: "s",
    name: "S",
    color: "var(--primary)",
    visible: true,
    measures: [{ notes }],
    lyricLines: [],
    hideEmptyVerses: false, hideWhenEmpty: false,
  }
  return makeTestScore([part], { slurs })
}

describe("setSlurDirection", () => {
  it("sets the direction on the target slur", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "sl1", "below")
    expect(result.score.slurs[0].direction).toBe("below")
  })

  it("leaves id/partId/startNoteId/endNoteId unchanged", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "sl1", "below")
    expect(result.score.slurs[0]).toMatchObject({
      id: "sl1",
      partId: "s",
      startNoteId: "n1",
      endNoteId: "n2",
    })
  })

  it("is a no-op returning the same score for an unknown id", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "unknown", "below")
    expect(result.score).toBe(score)
  })
})
