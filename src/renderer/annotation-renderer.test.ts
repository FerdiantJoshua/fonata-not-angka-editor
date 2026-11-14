import { describe, it, expect } from "vitest"
import { cumulativeQuartersBeforeMeasure } from "./annotation-renderer"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"

describe("cumulativeQuartersBeforeMeasure", () => {
  it("counts full bars at the meter's length", () => {
    const score = makeTestScore([makeTestPart("s", "S", 3)])
    expect(cumulativeQuartersBeforeMeasure(score)).toEqual([0, 4, 8])
  })

  it("counts a pickup bar at its own length so later bars stay in left-to-right order", () => {
    const score = makeTestScore([makeTestPart("s", "S", 3)])
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: { numerator: 2, denominator: 4 } }
    score.measureProperties[2] = { ...score.measureProperties[2], partialLength: { numerator: 2, denominator: 4 } }
    expect(cumulativeQuartersBeforeMeasure(score)).toEqual([0, 2, 6])
  })
})
