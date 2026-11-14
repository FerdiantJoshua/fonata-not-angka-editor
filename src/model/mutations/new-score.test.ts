import { describe, it, expect } from "vitest"
import { createNewScore, type NewScoreSettings } from "./new-score"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { hasPickup } from "../accessors/access"
import { computeLayout } from "@/src/renderer/layout"

function makeSettings(overrides: Partial<NewScoreSettings> = {}): NewScoreSettings {
  return {
    title: "New Score",
    subtitle: "",
    composer: "",
    key: "C",
    composerLabel: "",
    lyricist: "",
    arranger: "",
    footerText: "",
    tonicMode: "do",
    timeSignature: "4/4",
    tempoBpm: 100,
    voiceCount: 1,
    measuresPerRow: 4,
    pickupBeats: null,
    ...overrides,
  }
}

describe("createNewScore", () => {
  it("resets measureProperties to exactly the new measure count with defaults, none of the previous score's entries surviving", () => {
    const oldPart = makeTestPart("s", "S", 40)
    const previousScore = makeTestScore([oldPart])
    previousScore.measureProperties[9] = { ...previousScore.measureProperties[9], keyChange: { key: "Db", tonicMode: "do" } }
    previousScore.measureProperties[17] = { ...previousScore.measureProperties[17], timeSignatureChange: { numerator: 3, denominator: 4 } }
    previousScore.measureProperties[20] = { ...previousScore.measureProperties[20], collapsed: true, collapseGroupSize: 3 }

    const { score } = createNewScore(previousScore, makeSettings())

    expect(score.measureProperties).toHaveLength(8)
    expect(score.parts[0].measures).toHaveLength(8)
    for (const mp of score.measureProperties) {
      expect(mp.keyChange).toBeNull()
      expect(mp.timeSignatureChange).toBeNull()
      expect(mp.collapsed).toBe(false)
      expect(mp.collapseGroupSize).toBeNull()
    }
  })

  it("satisfies the length invariant for any voice count", () => {
    const previousScore = makeTestScore([makeTestPart("s", "S", 40)])
    const { score } = createNewScore(previousScore, makeSettings({ voiceCount: 3 }))
    expect(score.measureProperties.length).toBe(score.parts[0].measures.length)
    for (const part of score.parts) {
      expect(part.measures.length).toBe(score.measureProperties.length)
    }
  })

  it("resets voltas to empty, none of the previous score's voltas surviving", () => {
    const previousScore = makeTestScore([makeTestPart("s", "S", 40)], {
      voltas: [{ id: "v1", startIndex: 2, endIndex: 4, text: "1." }],
    })
    const { score } = createNewScore(previousScore, makeSettings())
    expect(score.voltas).toEqual([])
  })
})

describe("createNewScore with a pickup", () => {
  it("3/4 with a 1-beat pickup: one quarter rest in bar 0, two in the last bar", () => {
    const previousScore = makeTestScore([makeTestPart("s", "S", 1)])
    const { score } = createNewScore(previousScore, makeSettings({ timeSignature: "3/4", pickupBeats: 1 }))
    const part = score.parts[0]
    const lastIndex = part.measures.length - 1
    expect(part.measures[0].notes).toHaveLength(1)
    expect(part.measures[lastIndex].notes).toHaveLength(2)
    expect(part.measures[1].notes).toHaveLength(3)
    expect(hasPickup(score)).toBe(true)
    expect(computeLayout(score, 1000).invalidMeasures.size).toBe(0)
  })

  it("leaves no pickup when pickupBeats is null", () => {
    const previousScore = makeTestScore([makeTestPart("s", "S", 1)])
    const { score } = createNewScore(previousScore, makeSettings())
    expect(hasPickup(score)).toBe(false)
  })
})
