import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { reorderParts } from "./parts"
import type { Score, Part } from "../types"

function makePart(id: string, name: string, measureCount = 1): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, (_, i) =>
      createMeasure(i, { numerator: 4, denominator: 4 }, i === measureCount - 1 ? "final" : "normal"),
    ),
    lyricLines: [],
    hideEmptyVerses: false,
  }
}

function makeScore(parts: Part[]): Score {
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
    pageBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

describe("reorderParts", () => {
  it("moves a part to a new index", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A"), makePart("t", "T"), makePart("b", "B")])
    const result = reorderParts(score, "t", 1)
    expect(result.score.parts.map((p) => p.id)).toEqual(["s", "t", "a", "b"])
  })

  it("keeps part IDs stable (no new IDs, no re-creation)", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = reorderParts(score, "a", 0)
    expect(result.score.parts[0]).toBe(score.parts[1])
    expect(result.score.parts[1]).toBe(score.parts[0])
  })

  it("no-ops when the part is already at the target index", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = reorderParts(score, "s", 0)
    expect(result.score).toBe(score)
  })

  it("no-ops for an unknown part id", () => {
    const score = makeScore([makePart("s", "S")])
    const result = reorderParts(score, "missing", 0)
    expect(result.score).toBe(score)
  })
})
