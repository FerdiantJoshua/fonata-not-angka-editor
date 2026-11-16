// Shared test-only factories for building a Score with parts and matching
// measureProperties, so individual test files stop constructing Measure
// literals inline. Not exported from the model barrel — import directly.
import { createMeasure, createMeasureProperty } from "./accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "./constants"
import type { Score, Part, MeasureProperty } from "./types"

export function makeTestPart(
  id: string,
  name: string,
  measureCount = 1,
  timeSignature: { numerator: number; denominator: number } = { numerator: 4, denominator: 4 },
): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, () => createMeasure(timeSignature)),
    lyricLines: [],
    hideEmptyVerses: false, hideWhenEmpty: false,
  }
}

export function makeTestMeasureProperties(count: number): MeasureProperty[] {
  return Array.from({ length: count }, (_, i) => createMeasureProperty(i === count - 1 ? "final" : "normal"))
}

export function makeTestScore(parts: Part[], overrides: Partial<Score> = {}): Score {
  const measureCount = parts[0]?.measures.length ?? 0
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
    measureProperties: makeTestMeasureProperties(measureCount),
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    pageBreaks: [],
    slurs: [],
    annotations: [],
    voltas: [],
    chords: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}
