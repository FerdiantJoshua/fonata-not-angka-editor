// DEMO_SCORE + samples cover most model features already (tuplets, dots, ties,
// lyrics, annotations, key/time changes, line, page and mid-bar breaks). The synthetic
// fixtures below cover what they don't.
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka, serializeNotangka } from "./notangka-file"
import { DEMO_SCORE } from "../model/demo-score"
import { CURRENT_VERSION } from "../model/constants"
import { createMeasure } from "../model/accessors/factory"
import { makeTestPart, makeTestScore } from "../model/test-helpers"
import type { MidBarBreakBarline, Score } from "../model"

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
  it("DEMO_SCORE (tuplets, dots, ties, lyrics, annotations, key/time changes, line, page and mid-bar breaks)", () => {
    // Fails if someone empties the list, so this test keeps covering mid-bar breaks.
    expect(DEMO_SCORE.midBarBreaks.map((midBarBreak) => midBarBreak.kind)).toEqual(["line", "page"])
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
    const timeSignature = { numerator: 4, denominator: 4 }
    const part = {
      id: "s",
      name: "S",
      color: "var(--primary)",
      visible: true,
      measures: [createMeasure(timeSignature), createMeasure(timeSignature)],
      lyricLines: [],
      hideEmptyVerses: false, hideWhenEmpty: false,
    }
    const score: Score = makeTestScore([part], {
      id: "collapsed-fixture",
      title: "Collapsed Multi-rest Fixture",
      measureProperties: [
        { barlineEnd: "normal", timeSignatureChange: null, keyChange: null, collapsed: true, collapseGroupSize: 2, repeatStart: false, repeatEnd: false, repetitionCount: null, partialLength: null },
        { barlineEnd: "final", timeSignatureChange: null, keyChange: null, collapsed: true, collapseGroupSize: null, repeatStart: false, repeatEnd: false, repetitionCount: null, partialLength: null },
      ],
    })
    expectSuccessfulRoundTrip(score)
  })

  it("repeat marks, a repetition count, and two adjacent voltas", () => {
    const timeSignature = { numerator: 4, denominator: 4 }
    const part = {
      id: "s",
      name: "S",
      color: "var(--primary)",
      visible: true,
      measures: Array.from({ length: 8 }, () => createMeasure(timeSignature)),
      lyricLines: [],
      hideEmptyVerses: false, hideWhenEmpty: false,
    }
    const score: Score = makeTestScore([part], {
      id: "repeat-volta-fixture",
      title: "Repeat + Volta Fixture",
      measureProperties: Array.from({ length: 8 }, (_, i) => ({
        barlineEnd: i === 7 ? "final" : "normal",
        timeSignatureChange: null,
        keyChange: null,
        collapsed: false,
        collapseGroupSize: null,
        repeatStart: i === 0,
        repeatEnd: i === 5,
        repetitionCount: i === 5 ? 3 : null,
        partialLength: null,
      })),
      voltas: [
        { id: "v1", startIndex: 4, endIndex: 4, text: "1." },
        { id: "v2", startIndex: 5, endIndex: 5, text: "2." },
      ],
    })
    expectSuccessfulRoundTrip(score)
  })
})

describe("round trip — mid-bar breaks and print finishing (3.11)", () => {
  it("every barline choice survives save → open, for both kinds", () => {
    const barlines: MidBarBreakBarline[] = ["none", "normal", "double", "final", "heavy", "double-heavy"]
    for (const kind of ["line", "page"] as const) {
      expectSuccessfulRoundTrip(makeTestScore([makeTestPart("s", "S", barlines.length)], {
        midBarBreaks: barlines.map((barline, measureIndex) => ({ measureIndex, eighthOffset: 4, kind, barline })),
      }))
    }
  })

  it("print finishing settings survive when switched on", () => {
    const base = makeTestScore([makeTestPart("s", "S", 1)])
    expectSuccessfulRoundTrip({
      ...base,
      displaySettings: {
        ...base.displaySettings,
        stretchRows: true, alignBarlines: true, fillPageHeight: true,
        showVerseNumbers: true, hidePartLabels: true, keyTempoOneLine: true,
      },
    })
  })
})

describe("round trip — change label style (3.6)", () => {
  it("styled key and meter changes survive save → open at the current version", () => {
    const score = makeTestScore([], {})
    const base = DEMO_SCORE
    const styled: Score = {
      ...base,
      measureProperties: base.measureProperties.map((mp, i) =>
        i === 1 ? { ...mp, keyChange: { key: "E", tonicMode: "do", italic: false, bold: true }, timeSignatureChange: { numerator: 3, denominator: 4, italic: false, bold: false } } : mp,
      ),
    }
    void score
    expectSuccessfulRoundTrip(styled)
  })
})

describe("round trip — divisi (3.7)", () => {
  it("split pitches survive save → open at the current version", () => {
    const part = makeTestPart("s", "S", 1)
    const [first, ...rest] = part.measures[0].notes
    part.measures[0].notes = [
      { ...first, type: "note", degree: 1, divisi: [{ degree: 3, octave: 0, accidental: "flat" }, { degree: 5, octave: -1, accidental: null }] },
      ...rest,
    ]
    expectSuccessfulRoundTrip(makeTestScore([part]))
  })

  it("a 3.6 file loads with no divisi field added", () => {
    const text = serializeNotangka(makeTestScore([makeTestPart("s", "S", 1)]), {}).replace(/"version":\s*"3\.7"/g, '"version": "3.6"')
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") expect(JSON.stringify(result.score)).not.toContain("divisi")
  })
})
