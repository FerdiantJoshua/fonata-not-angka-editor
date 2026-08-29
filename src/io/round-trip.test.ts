// DEMO_SCORE + samples cover most model features already (tuplets, dots, ties,
// lyrics, annotations, key/time changes, line breaks). One synthetic fixture below
// covers what they don't: a collapsed multi-rest.
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka, serializeNotangka } from "./notangka-file"
import { DEMO_SCORE } from "../model/demo-score"
import { DEFAULT_DISPLAY_SETTINGS, CURRENT_VERSION } from "../model/constants"
import { createMeasure } from "../model/accessors/factory"
import type { Score } from "../model"

const SAMPLE_DIR = resolve(__dirname, "../../sample")

// serializeNotangka always stamps CURRENT_VERSION — an older-version input comes
// back bumped. That's expected (first save of an old score), not a bug.
function expectSuccessfulRoundTrip(score: Score) {
  const result = parseNotangka(serializeNotangka(score, {}))
  expect(result.kind).toBe("success")
  if (result.kind === "success") {
    expect(result.score).toEqual({ ...score, version: CURRENT_VERSION })
  }
}

describe("round-trip: serialize -> parse deep equality", () => {
  it("DEMO_SCORE (tuplets, dots, ties, lyrics, annotations, key/time changes, line breaks)", () => {
    expectSuccessfulRoundTrip(DEMO_SCORE)
  })

  it("demo-score-sample.json", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "demo-score-sample.json"), "utf8")
    const first = parseNotangka(text)
    expect(first.kind).toBe("success")
    if (first.kind !== "success") return
    expectSuccessfulRoundTrip(first.score)
  })

  it("bagimu-negri-sample.json", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "bagimu-negri-sample.json"), "utf8")
    const first = parseNotangka(text)
    expect(first.kind).toBe("success")
    if (first.kind !== "success") return
    expectSuccessfulRoundTrip(first.score)
  })

  it("a collapsed multi-rest (no fixture above exercises this)", () => {
    const headMeasure = { ...createMeasure(0, { numerator: 4, denominator: 4 }, "normal"), collapsed: true, collapseGroupSize: 2 }
    const tailMeasure = { ...createMeasure(1, { numerator: 4, denominator: 4 }, "final"), collapsed: true, collapseGroupSize: null }
    const score: Score = {
      id: "collapsed-fixture",
      version: CURRENT_VERSION,
      title: "Collapsed Multi-rest Fixture",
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
          measures: [headMeasure, tailMeasure],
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
    }
    expectSuccessfulRoundTrip(score)
  })
})
