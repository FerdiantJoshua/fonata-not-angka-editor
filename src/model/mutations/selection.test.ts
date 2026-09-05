import { describe, it, expect } from "vitest"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { setSlurDirection } from "./selection"
import type { Score, Part, Note, Slur } from "../types"

function makeNote(id: string, degree: 1 | 2 | 3 | 4 | 5 | 6 | 7): Note {
  return {
    id,
    type: "note",
    degree,
    octave: 0,
    accidental: null,
    duration: "quarter",
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

function makeScore(notes: Note[], slurs: Slur[]): Score {
  const part: Part = {
    id: "s",
    name: "S",
    color: "var(--primary)",
    visible: true,
    measures: [
      {
        index: 0,
        notes,
        barlineEnd: "final",
        timeSignatureChange: null,
        keyChange: null,
        collapsed: false,
        collapseGroupSize: null,
      },
    ],
    lyricLines: [],
    hideEmptyVerses: false,
  }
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
    parts: [part],
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    pageBreaks: [],
    slurs,
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

describe("setSlurDirection", () => {
  it("sets the direction on the target slur", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "sl1", "below")
    expect(result.score.slurs[0].direction).toBe("below")
  })

  it("leaves id/partId/startNoteId/endNoteId unchanged", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "sl1", "below")
    expect(result.score.slurs[0]).toMatchObject({
      id: "sl1",
      partId: "s",
      startNoteId: "n1",
      endNoteId: "n2",
    })
  })

  it("is a no-op returning the same score for an unknown id", () => {
    const slur: Slur = { id: "sl1", partId: "s", startNoteId: "n1", endNoteId: "n2", direction: "above" }
    const score = makeScore([makeNote("n1", 1), makeNote("n2", 2)], [slur])
    const result = setSlurDirection(score, "unknown", "below")
    expect(result.score).toBe(score)
  })
})
