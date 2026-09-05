import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { deleteMeasureAtCursor, insertMeasureAfterCursor, collapseMeasures, toggleLineBreakAfterMeasure, togglePageBreakAfterMeasure } from "./measure-ops"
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
    hideEmptyVerses: false,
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
    pageBreaks: [],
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
    endNoteId: null,
    type: "text",
    value: "rit.",
    italic: true,
    ...patch,
  }
}

// ── deleteMeasureAtCursor bookkeeping ────────────────────────────────────────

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

  it("clamps a span annotation's endNoteId when its end anchor is deleted", () => {
    const part = makePart("p1", "S", 8) // bars 0-7, notes 0..3 per bar (4/4 quarter rests)
    const span = annotationAt(4, {
      partId: "p1",
      noteId: part.measures[4].notes[0].id,
      endNoteId: part.measures[7].notes[3].id,
      type: "hairpin",
      value: "cresc",
    })
    const score = makeScore([part], { annotations: [span] })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 7, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(1)
    const survivor = result.score.annotations[0]
    expect(survivor.noteId).toBe(part.measures[4].notes[0].id)
    expect(survivor.endNoteId).toBe(part.measures[6].notes[3].id)
  })

  it("clamps a span annotation's noteId when its start anchor is deleted", () => {
    const part = makePart("p1", "S", 8)
    const span = annotationAt(4, {
      partId: "p1",
      noteId: part.measures[4].notes[0].id,
      endNoteId: part.measures[7].notes[3].id,
      type: "hairpin",
      value: "cresc",
    })
    const score = makeScore([part], { annotations: [span] })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 4, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(1)
    const survivor = result.score.annotations[0]
    expect(survivor.noteId).toBe(part.measures[5].notes[0].id)
    expect(survivor.endNoteId).toBe(part.measures[7].notes[3].id)
  })

  it("removes a span annotation when every note it covers is deleted", () => {
    const part = makePart("p1", "S", 8)
    const span = annotationAt(4, {
      partId: "p1",
      noteId: part.measures[4].notes[0].id,
      endNoteId: part.measures[4].notes[3].id,
      type: "hairpin",
      value: "cresc",
    })
    const score = makeScore([part], { annotations: [span] })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 4, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(0)
  })

  it("leaves an unaffected point annotation untouched by span-clamp logic", () => {
    const part = makePart("p1", "S", 8)
    const point = annotationAt(1, { partId: "p1", noteId: part.measures[1].notes[0].id, type: "dynamic", value: "mf" })
    const score = makeScore([part], { annotations: [point] })
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.annotations).toHaveLength(1)
    expect(result.score.annotations[0]).toMatchObject({ measureIndex: 1, noteId: part.measures[1].notes[0].id })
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

// ── placeSequence structural sharing ─────────────────────────────────────────

describe("placeSequence structural sharing", () => {
  it("keeps untouched parts and measures reference-identical after note entry", () => {
    const score = makeScore([makePart("p1", "S", 3), makePart("p2", "A", 3)])
    const result = insertNoteAtCursor(score, { partId: "p1", measureIndex: 1, noteIndex: 0 }, {
      degree: 3,
      duration: "quarter",
      octave: 0,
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

// ── Block-aware line break ────────────────────────────────────────────────────

describe("toggleLineBreakAfterMeasure — collapsed-block awareness", () => {
  // 6 measures, all rest-only, collapse measures 2-4 (0-based) into one block of 3.
  function makeScoreWithBlock() {
    const score = makeScore([makePart("p1", "S", 6)])
    const collapsed = collapseMeasures(score, 2, 3)
    expect(collapsed.rejected).toBeUndefined()
    return collapsed.score
  }

  it("toggling 'after bar 1' (the bar right before the block) stores the block's head index, not the naive N+1", () => {
    const score = makeScoreWithBlock()
    const result = toggleLineBreakAfterMeasure(score, 1)
    // Naive N+1 = 2, which IS the block's own head — same value here, sanity check it's stored.
    expect(result.score.lineBreaks).toEqual([2])
  })

  it("toggling 'after bar N' where N itself is inside the block redirects to the block's head, never an interior index", () => {
    const score = makeScoreWithBlock()
    // measureIndex 3 is an interior measure of the block (head=2, size=3 → covers 2,3,4).
    const result = toggleLineBreakAfterMeasure(score, 3)
    expect(result.score.lineBreaks).toEqual([2])
    expect(result.score.lineBreaks).not.toContain(3)
    expect(result.score.lineBreaks).not.toContain(4)
  })

  it("is symmetric — toggling the same target twice removes the break", () => {
    const score = makeScoreWithBlock()
    const once = toggleLineBreakAfterMeasure(score, 3).score
    expect(once.lineBreaks).toEqual([2])
    const twice = toggleLineBreakAfterMeasure(once, 1).score  // same effective target (block head)
    expect(twice.lineBreaks).toEqual([])
  })

  it("bars unrelated to the block map normally (naive N+1, unaffected by block-awareness)", () => {
    const score = makeScoreWithBlock()
    const result = toggleLineBreakAfterMeasure(score, 0)
    expect(result.score.lineBreaks).toEqual([1])
  })

  it("no-op on the part's last measure", () => {
    const score = makeScoreWithBlock()
    const result = toggleLineBreakAfterMeasure(score, 5)
    expect(result.score.lineBreaks).toEqual([])
  })
})

// ── Manual page break ──────────────────────────────────────────────────────
// pageBreaks and lineBreaks are independent arrays — toggling one never writes the other.

describe("togglePageBreakAfterMeasure — independent of lineBreaks", () => {
  it("stores only in pageBreaks, leaving lineBreaks untouched", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const result = togglePageBreakAfterMeasure(score, 1)
    expect(result.score.pageBreaks).toEqual([2])
    expect(result.score.lineBreaks).toEqual([])
  })

  it("is symmetric — toggling the same target twice removes the break, in one step", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const once = togglePageBreakAfterMeasure(score, 1).score
    expect(once.pageBreaks).toEqual([2])
    const twice = togglePageBreakAfterMeasure(once, 1).score
    expect(twice.pageBreaks).toEqual([])
  })

  it("does not disturb an independently-set line break at the same measure", () => {
    let score = makeScore([makePart("p1", "S", 6)])
    score = toggleLineBreakAfterMeasure(score, 1).score
    expect(score.lineBreaks).toEqual([2])
    score = togglePageBreakAfterMeasure(score, 1).score
    expect(score.pageBreaks).toEqual([2])
    expect(score.lineBreaks).toEqual([2])  // unchanged by the page-break toggle
    score = togglePageBreakAfterMeasure(score, 1).score  // remove the page break only
    expect(score.pageBreaks).toEqual([])
    expect(score.lineBreaks).toEqual([2])  // line break survives independently
  })

  it("block-aware targeting mirrors toggleLineBreakAfterMeasure", () => {
    const score = collapseMeasures(makeScore([makePart("p1", "S", 6)]), 2, 3).score
    const result = togglePageBreakAfterMeasure(score, 3)  // interior of the block
    expect(result.score.pageBreaks).toEqual([2])
  })

  it("no-op on the part's last measure", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const result = togglePageBreakAfterMeasure(score, 5)
    expect(result.score.pageBreaks).toEqual([])
  })
})
