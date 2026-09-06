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
