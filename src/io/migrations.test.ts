import { describe, it, expect } from "vitest"
import { resolveMigrationChain, normalizeKeyChange, normalizeHideEmptyVerses } from "./migrations"
import { DEFAULT_DISPLAY_SETTINGS } from "../model/constants"
import { createMeasure } from "../model/accessors/factory"
import type { Score } from "../model"

function makeScore(overrides: Partial<Score> = {}): Score {
  return {
    id: "test-score",
    version: "1.1",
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
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

describe("resolveMigrationChain", () => {
  it("refuses a version newer than CURRENT_VERSION", () => {
    const result = resolveMigrationChain("2.0")
    expect(result).toEqual({ ok: false, reason: "newer-version" })
  })

  it("resolves a MINOR-older version to an empty chain", () => {
    const result = resolveMigrationChain("1.0")
    expect(result).toEqual({ ok: true, chain: [] })
  })
})

describe("normalizeKeyChange", () => {
  it("normalises a legacy bare-string keyChange to the object form", () => {
    const score = makeScore()
    const measureWithLegacyKeyChange = {
      ...score.parts[0].measures[0],
      keyChange: "E" as unknown as null,
    }
    const legacyScore = {
      ...score,
      parts: [{ ...score.parts[0], measures: [measureWithLegacyKeyChange] }],
    }

    const normalized = normalizeKeyChange(legacyScore)

    expect(normalized.parts[0].measures[0].keyChange).toEqual({ key: "E", tonicMode: "do" })
  })

  it("leaves an already-normalised score unchanged", () => {
    const score = makeScore()
    expect(normalizeKeyChange(score)).toBe(score)
  })
})

describe("normalizeHideEmptyVerses", () => {
  it("normalises a null hideEmptyVerses (pre-existing data) to true", () => {
    const score = makeScore()
    const legacyScore = {
      ...score,
      parts: [{ ...score.parts[0], hideEmptyVerses: null }],
    }

    const normalized = normalizeHideEmptyVerses(legacyScore)

    expect(normalized.parts[0].hideEmptyVerses).toBe(true)
  })

  it("leaves an explicit false untouched", () => {
    const score = makeScore({ parts: [{ ...makeScore().parts[0], hideEmptyVerses: false }] })
    expect(normalizeHideEmptyVerses(score)).toBe(score)
  })
})
