import { describe, it, expect } from "vitest"
import { setRepeatStart, setRepeatEnd, setRepetitionCount } from "./repeats"
import { makeTestPart, makeTestScore } from "../test-helpers"

function makeScore() {
  return makeTestScore([makeTestPart("s", "S", 3)])
}

describe("setRepeatStart / setRepeatEnd", () => {
  it("leaves barlineEnd untouched across a repeatEnd on/off cycle", () => {
    let score = makeScore()
    score = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === 0 ? { ...mp, barlineEnd: "double" } : mp)),
    }

    score = setRepeatEnd(score, 0, true).score
    expect(score.measureProperties[0].barlineEnd).toBe("double")
    expect(score.measureProperties[0].repeatEnd).toBe(true)

    score = setRepeatEnd(score, 0, false).score
    expect(score.measureProperties[0].barlineEnd).toBe("double")
    expect(score.measureProperties[0].repeatEnd).toBe(false)
  })

  it("sets repeatStart on the target measure only", () => {
    const score = makeScore()
    const { score: next } = setRepeatStart(score, 1, true)
    expect(next.measureProperties[0].repeatStart).toBe(false)
    expect(next.measureProperties[1].repeatStart).toBe(true)
    expect(next.measureProperties[2].repeatStart).toBe(false)
  })
})

describe("setRepetitionCount", () => {
  it("sets and clears a repetition count", () => {
    const score = makeScore()
    const withCount = setRepetitionCount(score, 0, 3).score
    expect(withCount.measureProperties[0].repetitionCount).toBe(3)
    const cleared = setRepetitionCount(withCount, 0, null).score
    expect(cleared.measureProperties[0].repetitionCount).toBeNull()
  })
})
