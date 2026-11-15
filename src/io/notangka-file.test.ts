import { describe, it, expect } from "vitest"
import { parseNotangka, serializeNotangka } from "./notangka-file"
import { DEMO_SCORE } from "../model/demo-score"
import { DEFAULT_DISPLAY_SETTINGS, CURRENT_VERSION } from "../model/constants"
import { makeTestPart, makeTestScore } from "../model/test-helpers"
import type { Score } from "../model"

function makeScore(overrides: Partial<Score> = {}): Score {
  return makeTestScore([makeTestPart("s", "S")], { version: CURRENT_VERSION, ...overrides })
}

// A genuine pre-2.0 raw shape: measure attributes live per-part, no top-level measureProperties.
function makeLegacyRawScore(version: string, overrides: Record<string, unknown> = {}) {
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
        measures: [{
          index: 0,
          notes: [{ id: "n0", type: "rest", degree: null, octave: 0, accidental: null, duration: "quarter", voice: 1, tuplet: null, tied: false, articulations: [] }],
          barlineEnd: "final",
          timeSignatureChange: null,
          keyChange: null,
          collapsed: false,
          collapseGroupSize: null,
        }],
        lyricLines: [],
        hideEmptyVerses: false, hideWhenEmpty: false,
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

describe("parseNotangka — accepted shapes", () => {
  it("parses the envelope shape", () => {
    const score = makeScore()
    const text = JSON.stringify({
      format: "notangka",
      version: CURRENT_VERSION,
      score,
      exportPrefs: { foo: "bar" },
      savedAt: "2026-01-01T00:00:00.000Z",
    })

    const result = parseNotangka(text)

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.id).toBe("test-score")
      expect(result.exportPrefs).toEqual({ foo: "bar" })
    }
  })

  it("parses the bare-score shape", () => {
    const score = makeScore()
    const result = parseNotangka(JSON.stringify(score))

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.id).toBe("test-score")
      expect(result.exportPrefs).toEqual({})
    }
  })

  it("parses the storage-dump shape", () => {
    const score = makeScore()
    const text = JSON.stringify({ "not-angka-score-v1": JSON.stringify(score) })

    const result = parseNotangka(text)

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.id).toBe("test-score")
    }
  })

  it("rejects a shape matching none of the three, without listing missing fields", () => {
    const result = parseNotangka(JSON.stringify({ some: "unrelated", object: true }))

    expect(result.kind).toBe("hard-failure")
    if (result.kind === "hard-failure") {
      expect(result.reason).toBe("unrecognized-shape")
    }
  })

  it("rejects malformed JSON", () => {
    const result = parseNotangka("{ not valid json")

    expect(result.kind).toBe("hard-failure")
    if (result.kind === "hard-failure") {
      expect(result.reason).toBe("invalid-json")
    }
  })
})

describe("parseNotangka — legacy hideEmptyVerses", () => {
  it("normalizes a part with no hideEmptyVerses key (pre-v1.3 file) to true", () => {
    const raw = makeLegacyRawScore("1.2")
    const { hideEmptyVerses: _omit, ...legacyPart } = raw.parts[0]
    const legacyScore = { ...raw, parts: [legacyPart] }

    const result = parseNotangka(JSON.stringify(legacyScore))

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.parts[0].hideEmptyVerses).toBe(true)
    }
  })
})

describe("parseNotangka — legacy endNoteId (v1.4 format bump)", () => {
  it("opens a 1.3 file with no endNoteId key on its annotations, defaulting every one to null (a point annotation)", () => {
    const legacyScore = makeLegacyRawScore("1.3", {
      annotations: [
        { id: "a1", partId: "s", measureIndex: 0, noteId: "n1", type: "dynamic", value: "mf", italic: false },
      ],
    })

    const result = parseNotangka(JSON.stringify(legacyScore))

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.annotations[0].endNoteId).toBeNull()
    }
  })
})

describe("parseNotangka <-> serializeNotangka round-trip", () => {
  it("round-trips DEMO_SCORE", () => {
    const result = parseNotangka(serializeNotangka(DEMO_SCORE, {}))

    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score).toEqual(DEMO_SCORE)
    }
  })
})

describe("parseNotangka — lyricFontSize (v3.3)", () => {
  it("loads a 3.2 file without lyricFontSize, defaulting to null", () => {
    const raw = JSON.parse(JSON.stringify(makeScore({ version: "3.2" })))
    delete raw.displaySettings.lyricFontSize
    const result = parseNotangka(JSON.stringify(raw))
    expect(result.kind).toBe("success")
    if (result.kind === "success") expect(result.score.displaySettings.lyricFontSize).toBeNull()
  })

  it("preserves lyricFontSize 14 through a round trip", () => {
    const base = makeScore()
    const score: Score = { ...base, displaySettings: { ...base.displaySettings, lyricFontSize: 14 } }
    const result = parseNotangka(serializeNotangka(score, {}))
    expect(result.kind).toBe("success")
    if (result.kind === "success") expect(result.score.displaySettings.lyricFontSize).toBe(14)
  })
})

describe("parseNotangka — lyricSyllableMargin (v3.5)", () => {
  it("loads a 3.4 file without lyricSyllableMargin, defaulting to 1.5", () => {
    const raw = JSON.parse(JSON.stringify(makeScore({ version: "3.4" })))
    delete raw.displaySettings.lyricSyllableMargin
    const result = parseNotangka(JSON.stringify(raw))
    expect(result.kind).toBe("success")
    if (result.kind === "success") expect(result.score.displaySettings.lyricSyllableMargin).toBe(1.5)
  })

  it("preserves lyricSyllableMargin 4 through a round trip", () => {
    const base = makeScore()
    const score: Score = { ...base, displaySettings: { ...base.displaySettings, lyricSyllableMargin: 4 } }
    const result = parseNotangka(serializeNotangka(score, {}))
    expect(result.kind).toBe("success")
    if (result.kind === "success") expect(result.score.displaySettings.lyricSyllableMargin).toBe(4)
  })
})

describe("parseNotangka — part-hiding fields (v3.1)", () => {
  function make30Json() {
    const score = makeScore({ version: "3.0" })
    const raw = JSON.parse(JSON.stringify(score))
    delete raw.parts[0].hideWhenEmpty
    delete raw.displaySettings.showAllPartsOnFirstSystem
    return raw
  }

  it("loads a 3.0 file without the fields, both defaulting to false", () => {
    const result = parseNotangka(JSON.stringify(make30Json()))
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.parts[0].hideWhenEmpty).toBe(false)
      expect(result.score.displaySettings.showAllPartsOnFirstSystem).toBe(false)
    }
  })

  it("preserves true values through a round trip, stamped at current version", () => {
    const base = makeScore()
    const score: Score = {
      ...base,
      parts: [{ ...base.parts[0], hideWhenEmpty: true }],
      displaySettings: { ...base.displaySettings, showAllPartsOnFirstSystem: true },
    }
    const result = parseNotangka(serializeNotangka(score, {}))
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.parts[0].hideWhenEmpty).toBe(true)
      expect(result.score.displaySettings.showAllPartsOnFirstSystem).toBe(true)
      expect(result.score.version).toBe("3.7")
    }
  })

  it("rejects a non-boolean hideWhenEmpty", () => {
    const raw = make30Json()
    raw.parts[0].hideWhenEmpty = "yes"
    const result = parseNotangka(JSON.stringify(raw))
    expect(result.kind).not.toBe("success")
  })
})
