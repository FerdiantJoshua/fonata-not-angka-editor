import { describe, it, expect } from "vitest"
import { resolveMigrationChain, applyMigrationChain, normalizeHideEmptyVerses, migrations } from "./migrations"
import { makeTestScore } from "../model/test-helpers"
import type { Score } from "../model"

function makeLegacy1_4Measure(overrides: Record<string, unknown> = {}) {
  return {
    index: 0,
    notes: [{ id: "n0", type: "rest", degree: null, octave: 0, accidental: null, duration: "quarter", voice: 1, tuplet: null, tied: false, articulations: [] }],
    barlineEnd: "normal",
    timeSignatureChange: null,
    keyChange: null,
    collapsed: false,
    collapseGroupSize: null,
    ...overrides,
  }
}

function makeLegacyRawScore(partsMeasures: ReturnType<typeof makeLegacy1_4Measure>[][], overrides: Record<string, unknown> = {}) {
  return {
    id: "legacy-score",
    version: "1.4",
    title: "Legacy",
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
    parts: partsMeasures.map((measures, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      color: "var(--primary)",
      visible: true,
      measures,
      lyricLines: [],
      hideEmptyVerses: false,
    })),
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    pageBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: {
      fontSize: 16, lineSpacing: 6, voiceRowHeight: 32, voiceLabelWidth: 28,
      margins: { top: 20, right: 20, bottom: 20, left: 20 }, pageSize: "A4", showBarNumbers: true,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

describe("resolveMigrationChain", () => {
  it("refuses a version newer than CURRENT_VERSION", () => {
    const result = resolveMigrationChain("2.1")
    expect(result).toEqual({ ok: false, reason: "newer-version" })
  })

  it("resolves the current version to an empty chain", () => {
    const result = resolveMigrationChain("2.0")
    expect(result).toEqual({ ok: true, chain: [] })
  })

  it("resolves a MAJOR-older version to the registered 1.4 -> 2.0 step, regardless of which 1.x MINOR it started at", () => {
    const result = resolveMigrationChain("1.0")
    expect(result).toEqual({ ok: true, chain: [migrations[0]] })
  })

  it("refuses a version with no resolvable path", () => {
    const result = resolveMigrationChain("0.5")
    // 0.x has no registered migration step, so no path exists to 2.0.
    expect(result.ok).toBe(false)
  })
})

describe("1.4 -> 2.0 migration", () => {
  it("lifts each measure's five attributes into measureProperties, once per index", () => {
    const raw = makeLegacyRawScore([
      [
        makeLegacy1_4Measure({ barlineEnd: "double" }),
        makeLegacy1_4Measure({ index: 1, barlineEnd: "final", keyChange: { key: "Db", tonicMode: "do" } }),
      ],
    ])
    const { result, issues } = applyMigrationChain(raw, [migrations[0]])
    expect(issues).toEqual([])
    const migrated = result as Score
    expect(migrated.version).toBe("2.0")
    expect(migrated.measureProperties).toHaveLength(2)
    expect(migrated.measureProperties[0].barlineEnd).toBe("double")
    expect(migrated.measureProperties[1]).toMatchObject({ barlineEnd: "final", keyChange: { key: "Db", tonicMode: "do" } })
    expect(migrated.parts[0].measures[0]).toEqual({ notes: raw.parts[0].measures[0].notes })
    expect("index" in migrated.parts[0].measures[0]).toBe(false)
    expect("barlineEnd" in migrated.parts[0].measures[0]).toBe(false)
  })

  it("normalises a legacy bare-string keyChange using the score's tonic mode", () => {
    const raw = makeLegacyRawScore([[makeLegacy1_4Measure({ keyChange: "E" })]], { tonicMode: "la" })
    const { result } = applyMigrationChain(raw, [migrations[0]])
    const migrated = result as Score
    expect(migrated.measureProperties[0].keyChange).toEqual({ key: "E", tonicMode: "la" })
  })

  it("resolves disagreeing parts to part 0's value and reports the divergence", () => {
    const raw = makeLegacyRawScore([
      [makeLegacy1_4Measure({ barlineEnd: "double" })],
      [makeLegacy1_4Measure({ barlineEnd: "normal" })],
    ])
    const { result, issues } = applyMigrationChain(raw, [migrations[0]])
    const migrated = result as Score
    expect(migrated.measureProperties[0].barlineEnd).toBe("double")
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0]).toContain("measureProperties[0].barlineEnd")
  })

  it("pads a shorter part with rest-filled measures instead of truncating the longer one", () => {
    const raw = makeLegacyRawScore([
      [makeLegacy1_4Measure({ index: 0 }), makeLegacy1_4Measure({ index: 1, barlineEnd: "final" })],
      [makeLegacy1_4Measure({ index: 0 })],
    ])
    const { result, issues } = applyMigrationChain(raw, [migrations[0]])
    const migrated = result as Score
    expect(migrated.measureProperties).toHaveLength(2)
    expect(migrated.parts[1].measures).toHaveLength(2)
    expect(migrated.parts[1].measures[1].notes.length).toBeGreaterThan(0)
    expect(migrated.parts[1].measures[1].notes.every((n) => n.type === "rest")).toBe(true)
    // No spurious divergence report — the padded index simply has no second value to disagree with.
    expect(issues).toEqual([])
  })
})

describe("normalizeHideEmptyVerses", () => {
  it("normalises a null hideEmptyVerses (pre-existing data) to true", () => {
    const score = makeTestScore([{
      id: "s", name: "S", color: "var(--primary)", visible: true,
      measures: [{ notes: [] }], lyricLines: [], hideEmptyVerses: null,
    }])
    const normalized = normalizeHideEmptyVerses(score)
    expect(normalized.parts[0].hideEmptyVerses).toBe(true)
  })

  it("leaves an explicit false untouched", () => {
    const score = makeTestScore([{
      id: "s", name: "S", color: "var(--primary)", visible: true,
      measures: [{ notes: [] }], lyricLines: [], hideEmptyVerses: false,
    }])
    expect(normalizeHideEmptyVerses(score)).toBe(score)
  })
})
