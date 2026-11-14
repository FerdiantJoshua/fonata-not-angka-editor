import { describe, it, expect } from "vitest"
import { expectedMeasureLength, hasPickup, displayBarNumber, pickupBeatsToLength, lengthToPickupBeats, pickupBeatOptions } from "./access"
import { createMeasureProperty } from "./factory"
import { makeTestScore, makeTestPart } from "../test-helpers"

function scoreWithProperties(properties: ReturnType<typeof createMeasureProperty>[]) {
  return makeTestScore([makeTestPart("s", "S")], { measureProperties: properties })
}

describe("pickupBeatsToLength / lengthToPickupBeats", () => {
  const fourFour = { numerator: 4, denominator: 4 }
  const sixEight = { numerator: 6, denominator: 8 }

  it("converts beat counts to reduced fractions", () => {
    expect(pickupBeatsToLength(2, fourFour)).toEqual({ numerator: 1, denominator: 2 })
    expect(pickupBeatsToLength(1.5, fourFour)).toEqual({ numerator: 3, denominator: 8 })
    expect(pickupBeatsToLength(0.5, sixEight)).toEqual({ numerator: 1, denominator: 16 })
  })

  it("round-trips back to beats", () => {
    for (const beats of [0.5, 1, 1.5, 2, 3.5]) {
      expect(lengthToPickupBeats(pickupBeatsToLength(beats, fourFour), fourFour)).toBe(beats)
    }
    expect(lengthToPickupBeats(pickupBeatsToLength(0.5, sixEight), sixEight)).toBe(0.5)
  })
})

describe("expectedMeasureLength", () => {
  it("falls back to the effective time signature, including after a change", () => {
    const score = scoreWithProperties([
      createMeasureProperty(),
      { ...createMeasureProperty(), timeSignatureChange: { numerator: 3, denominator: 4 } },
      createMeasureProperty(),
    ])
    expect(expectedMeasureLength(score, 0)).toEqual(score.timeSignature)
    expect(expectedMeasureLength(score, 2)).toEqual({ numerator: 3, denominator: 4 })
  })

  it("prefers the bar's own partialLength", () => {
    const score = scoreWithProperties([
      { ...createMeasureProperty(), partialLength: { numerator: 1, denominator: 2 } },
      createMeasureProperty(),
    ])
    expect(expectedMeasureLength(score, 0)).toEqual({ numerator: 1, denominator: 2 })
  })
})

describe("hasPickup / displayBarNumber", () => {
  it("reads bar 0 only", () => {
    const closingOnly = scoreWithProperties([
      createMeasureProperty(),
      { ...createMeasureProperty(), partialLength: { numerator: 1, denominator: 2 } },
    ])
    expect(hasPickup(closingOnly)).toBe(false)
    expect(displayBarNumber(closingOnly, 3)).toBe(4)
  })

  it("numbers from 0 with a pickup", () => {
    const score = scoreWithProperties([
      { ...createMeasureProperty(), partialLength: { numerator: 1, denominator: 2 } },
      createMeasureProperty(),
    ])
    expect(hasPickup(score)).toBe(true)
    expect(displayBarNumber(score, 3)).toBe(3)
  })
})

describe("pickupBeatOptions", () => {
  it("offers 0.5 through 3.5 in 4/4 and nothing else", () => {
    expect(pickupBeatOptions({ numerator: 4, denominator: 4 })).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5])
  })

  it("offers whole beats only for a /32 meter", () => {
    expect(pickupBeatOptions({ numerator: 3, denominator: 32 })).toEqual([1, 2])
  })
})
