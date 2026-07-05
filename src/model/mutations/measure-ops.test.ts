import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { deleteMeasureAtCursor, insertMeasureAfterCursor } from "./measure-ops"
import { insertNoteAtCursor } from "./entry"
import type { Score, Part, Annotation, Slur } from "../types"

function makePart(id: string, name: string, measureCount: number): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, (_, i) =>
      createMeasure(i, { numerator: 4, denominator: 4 }, i === measureCount - 1 ? "final" : "normal"),
    ),
    lyricLines: [],
  }
}

function makeScore(parts: Part[], patch: Partial<Score> = {}): Score {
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
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }
}

function annotationAt(measureIndex: number, patch: Partial<Annotation> = {}): Annotation {
  return {
    id: `ann-${measureIndex}-${Math.random().toString(36).slice(2, 6)}`,
    partId: null,
    measureIndex,
    noteId: null,
    type: "text",
    value: "rit.",
    italic: true,
    ...patch,
  }
}

// ── deleteMeasureAtCursor bookkeeping (spec: Measure-level mutations) ─────────

describe("deleteMeasureAtCursor bookkeeping", () => {
  it("shifts later annotation anchors down by one", () => {
    const score = makeScore([makePart("p1", "S", 10)], {
      annotations: [annotationAt(8)],
    })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(1)
    expect(result.score.annotations[0].measureIndex).toBe(7)
  })

  it("drops an annotation anchored at the deleted measure", () => {
    const score = makeScore([makePart("p1", "S", 10)], {
      annotations: [annotationAt(5), annotationAt(2)],
    })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(1)
    expect(result.score.annotations[0].measureIndex).toBe(2)
  })

  it("shifts and drops lineBreaks ([5, 9] with measure 5 deleted → [8])", () => {
    const score = makeScore([makePart("p1", "S", 10)], { lineBreaks: [5, 9] })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.lineBreaks).toEqual([8])
  })

  it("detaches slurs, note-anchored annotations, and lyric syllables referencing deleted notes", () => {
    const part = makePart("p1", "S", 4)
    const doomedNoteA = part.measures[2].notes[0]
    const doomedNoteB = part.measures[2].notes[3]
    const survivorNote = part.measures[1].notes[0]
    part.lyricLines = [{
      verseNumber: 1,
      syllables: {
        [doomedNoteA.id]: { text: "bye", connector: "none" },
        [survivorNote.id]: { text: "stay", connector: "none" },
      },
    }]
    const slurs: Slur[] = [
      { id: "slur-doomed", partId: "p1", startNoteId: doomedNoteA.id, endNoteId: doomedNoteB.id, direction: "above" },
      { id: "slur-kept", partId: "p1", startNoteId: survivorNote.id, endNoteId: part.measures[1].notes[2].id, direction: "above" },
    ]
    const annotations = [
      annotationAt(2, { partId: "p1", noteId: doomedNoteA.id, type: "dynamic", value: "mf" }),
      annotationAt(1, { partId: "p1", noteId: survivorNote.id, type: "dynamic", value: "p" }),
    ]
    const score = makeScore([part], { slurs, annotations })

    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 2, noteIndex: 0 })

    expect(result.score.slurs.map((s) => s.id)).toEqual(["slur-kept"])
    expect(result.score.annotations).toHaveLength(1)
    expect(result.score.annotations[0].value).toBe("p")
    const syllables = result.score.parts[0].lyricLines[0].syllables
    expect(Object.keys(syllables)).toEqual([survivorNote.id])
  })

  it("stays symmetric with insert: insert then delete restores anchors", () => {
    const score = makeScore([makePart("p1", "S", 6)], {
      annotations: [annotationAt(4)],
      lineBreaks: [4],
    })
    const inserted = insertMeasureAfterCursor(score, { partId: "p1", measureIndex: 1, noteIndex: 0 })
    expect(inserted.score.annotations[0].measureIndex).toBe(5)
    expect(inserted.score.lineBreaks).toEqual([5])
    const deleted = deleteMeasureAtCursor(inserted.score, { partId: "p1", measureIndex: 2, noteIndex: 0 })
    expect(deleted.score.annotations[0].measureIndex).toBe(4)
    expect(deleted.score.lineBreaks).toEqual([4])
  })
})

// ── placeSequence structural sharing (copy-on-write clone) ───────────────────

describe("placeSequence structural sharing", () => {
  it("keeps untouched parts and measures reference-identical after note entry", () => {
    const score = makeScore([makePart("p1", "S", 3), makePart("p2", "A", 3)])
    const result = insertNoteAtCursor(score, { partId: "p1", measureIndex: 1, noteIndex: 0 }, {
      degree: 3,
      duration: "quarter",
      octave: 0,
      accidental: null,
      articulations: [],
    })
    // The other part is untouched entirely
    expect(result.score.parts[1]).toBe(score.parts[1])
    // Within the edited part, only the written measure is replaced
    expect(result.score.parts[0]).not.toBe(score.parts[0])
    expect(result.score.parts[0].measures[0]).toBe(score.parts[0].measures[0])
    expect(result.score.parts[0].measures[2]).toBe(score.parts[0].measures[2])
    expect(result.score.parts[0].measures[1]).not.toBe(score.parts[0].measures[1])
    expect(result.score.parts[0].measures[1].notes[0].degree).toBe(3)
  })
})
