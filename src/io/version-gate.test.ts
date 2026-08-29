// The 1.0->1.1 bump is invisible in a plain round-trip test (both load identically).
// These assert the gate itself: newer file refused; older file comes back with the
// new fields *present* (proves .default() ran, not just absent).
import { describe, it, expect } from "vitest"
import { parseNotangka } from "./notangka-file"
import { DEFAULT_DISPLAY_SETTINGS } from "../model/constants"
import { createMeasure } from "../model/accessors/factory"

function makeBareScoreAtVersion(version: string, displaySettings: Record<string, unknown>) {
  return {
    id: "test-score",
    version,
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
    parts: [
      {
        id: "s",
        name: "S",
        color: "var(--primary)",
        visible: true,
        measures: [createMeasure(0, { numerator: 4, denominator: 4 }, "final")],
        lyricLines: [],
        hideEmptyVerses: false,
      },
    ],
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    pageBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

describe("version gate", () => {
  it("refuses a 2.0 fixture as a newer-version hard failure", () => {
    // 1.0-shaped displaySettings, at a MAJOR version this build doesn't know.
    const { pageSize, showBarNumbers, ...v1DisplaySettings } = DEFAULT_DISPLAY_SETTINGS
    void pageSize
    void showBarNumbers
    const score = makeBareScoreAtVersion("2.0", v1DisplaySettings)

    const result = parseNotangka(JSON.stringify(score))

    expect(result.kind).toBe("hard-failure")
    if (result.kind === "hard-failure") {
      expect(result.reason).toBe("newer-version")
    }
  })

  it("loads a 1.0 fixture with pageSize present (proving defaulting ran, not just absent)", () => {
    const { pageSize, showBarNumbers, ...v1DisplaySettings } = DEFAULT_DISPLAY_SETTINGS
    void pageSize
    void showBarNumbers
    const score = makeBareScoreAtVersion("1.0", v1DisplaySettings)
    expect("pageSize" in score.displaySettings).toBe(false)

    const result = parseNotangka(JSON.stringify(score))

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.displaySettings.pageSize).toBe("A4")
      expect(result.score.displaySettings.showBarNumbers).toBe(true)
    }
  })
})
