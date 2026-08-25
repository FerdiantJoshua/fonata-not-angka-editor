import { describe, it, expect } from "vitest"
import { createMeasure } from "@/src/model/accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS, BAR_NUMBER_BOX_WIDTH } from "@/src/model/constants"
import type { Score, Part } from "@/src/model/types"
import { computeLayout } from "./layout"

function makePart(id: string, name: string, measureCount: number): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, (_, i) =>
      createMeasure(i, { numerator: 4, denominator: 4 }, i === measureCount - 1 ? "final" : "normal"),
    ),
    lyricLines: [],
  }
}

function makeScore(parts: Part[], patch: Partial<Score> = {}): Score {
  return {
    id: "test-score",
    version: "1.0",
    title: "Test",
    subtitle: null,
    composer: null,
    composerLabel: null,
    lyricist: null,
    arranger: null,
    footerText: null,
    keySignature: { type: null, value: 0 },
    tonicMode: "do",
    timeSignature: { numerator: 4, denominator: 4 },
    tempo: { bpm: 100, label: null },
    parts,
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }
}

describe("computeLayout — showBarNumbers", () => {
  it("defaults to true and reserves the bar-number box width", () => {
    const score = makeScore([makePart("s", "Soprano", 2)])
    expect(score.displaySettings.showBarNumbers).toBe(true)
    const plan = computeLayout(score, 794)
    expect(plan.rows[0].contentX).toBe(
      score.displaySettings.margins.left + score.displaySettings.voiceLabelWidth + BAR_NUMBER_BOX_WIDTH,
    )
  })

  it("shifts measure content left by exactly BAR_NUMBER_BOX_WIDTH when off", () => {
    const withBoxes = makeScore([makePart("s", "Soprano", 2)])
    const withoutBoxes = makeScore([makePart("s", "Soprano", 2)], {
      displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showBarNumbers: false },
    })

    const planWith = computeLayout(withBoxes, 794)
    const planWithout = computeLayout(withoutBoxes, 794)

    expect(planWith.rows[0].contentX - planWithout.rows[0].contentX).toBe(BAR_NUMBER_BOX_WIDTH)
    expect(planWithout.rows[0].measures[0].x).toBe(planWith.rows[0].measures[0].x - BAR_NUMBER_BOX_WIDTH)
  })
})
