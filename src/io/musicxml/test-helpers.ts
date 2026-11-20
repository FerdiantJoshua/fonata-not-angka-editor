// Small score builders shared by the MusicXML export tests.
import type { Duration, MeasureProperty, Note, Part, Score } from "@/src/model"
import { CURRENT_VERSION, DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import { createMeasureProperty } from "@/src/model/accessors"

let idCounter = 0
const nextId = (prefix: string) => `${prefix}${++idCounter}`

export function note(
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  duration: Duration = "quarter",
  extra: Partial<Note> = {},
): Note {
  return {
    id: nextId("n"), type: "note", degree, octave: 0, accidental: null, duration,
    voice: 1, tuplet: null, tied: false, articulations: [], ...extra,
  }
}

export function rest(duration: Duration = "quarter", extra: Partial<Note> = {}): Note {
  return {
    id: nextId("r"), type: "rest", degree: null, octave: 0, accidental: null, duration,
    voice: 1, tuplet: null, tied: false, articulations: [], ...extra,
  }
}

export function sustain(duration: Duration = "quarter"): Note {
  return {
    id: nextId("d"), type: "dot", degree: null, octave: 0, accidental: null, duration,
    voice: 1, tuplet: null, tied: false, articulations: [],
  }
}

// n notes of one tuplet group (3 in the time of 2, etc.). First/last get start/end.
export function tupletNotes(count: number, normal: number, duration: Duration, degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 = 1): Note[] {
  return Array.from({ length: count }, (_, index) =>
    note(degree, duration, {
      tuplet: {
        position: index === 0 ? "start" : index === count - 1 ? "end" : "middle",
        ratio: { actual: count, normal },
      },
    }),
  )
}

export function makePart(id: string, measures: Note[][], extra: Partial<Part> = {}): Part {
  return {
    id, name: id, color: "red", visible: true,
    measures: measures.map((notes) => ({ notes })),
    lyricLines: [], hideEmptyVerses: false, hideWhenEmpty: false, ...extra,
  }
}

export interface ScoreFixture {
  parts: Note[][][]   // part → measure → notes
  overrides?: Partial<Score>
  measureProperties?: Partial<MeasureProperty>[]
}

// 4/4, Do = C, one part per entry (ids p1, p2, …).
export function makeScore(fixture: ScoreFixture): Score {
  const measureCount = fixture.parts[0].length
  const measureProperties = Array.from({ length: measureCount }, (_, index) => ({
    ...createMeasureProperty("normal"),
    ...(fixture.measureProperties?.[index] ?? {}),
  }))
  return {
    id: "test-score", version: CURRENT_VERSION, title: "Test", subtitle: null, composer: null, composerLabel: null,
    lyricist: null, arranger: null, footerText: null,
    keySignature: { type: null, value: 0 }, tonicMode: "do",
    timeSignature: { numerator: 4, denominator: 4 }, tempo: { bpm: 90, label: null },
    parts: fixture.parts.map((measures, index) => makePart(`p${index + 1}`, measures)),
    measureProperties, layoutMode: "onePerRow", measuresPerRow: 4, lineBreaks: [], pageBreaks: [],
    slurs: [], annotations: [], voltas: [], chords: [],
    displaySettings: { ...DEFAULT_DISPLAY_SETTINGS },
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    ...fixture.overrides,
  }
}
