import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "../test-helpers"
import { deleteMeasureAtCursor, insertMeasureAfterCursor, duplicateMeasure, collapseMeasures, toggleLineBreakAfterMeasure, togglePageBreakAfterMeasure } from "./measure-ops"
import { insertNoteAtCursor } from "./entry"
import type { Annotation, Slur } from "../types"
import { collapseRejectMessage } from "../constants"
import { setAnacrusis } from "./anacrusis"
import { computeLayout } from "@/src/renderer/layout"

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

// ── Volta index shifting ─────────────────────────────────────────────────────

describe("volta index shifting on insert/delete", () => {
  function scoreWithVolta(measureCount: number, startIndex: number, endIndex: number) {
    const score = makeScore([makePart("p1", "S", measureCount)])
    return { ...score, voltas: [{ id: "v1", startIndex, endIndex, text: "1." }] }
  }

  it("insert before the volta shifts the whole range forward", () => {
    const score = scoreWithVolta(10, 5, 7)
    const result = insertMeasureAfterCursor(score, { partId: "p1", measureIndex: 2, noteIndex: 0 })
    expect(result.score.voltas[0]).toMatchObject({ startIndex: 6, endIndex: 8 })
  })

  it("insert inside the volta widens it", () => {
    const score = scoreWithVolta(10, 5, 7)
    const result = insertMeasureAfterCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.voltas[0]).toMatchObject({ startIndex: 5, endIndex: 8 })
  })

  it("delete inside the volta narrows it", () => {
    const score = scoreWithVolta(10, 5, 7)
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 6, noteIndex: 0 })
    expect(result.score.voltas[0]).toMatchObject({ startIndex: 5, endIndex: 6 })
  })

  it("deleting the volta's only measure drops it", () => {
    const score = scoreWithVolta(10, 5, 5)
    const result = deleteMeasureAtCursor(score, { partId: "p1", measureIndex: 5, noteIndex: 0 })
    expect(result.score.voltas).toEqual([])
  })

  it("duplicateMeasure shifts a following volta identically to insertMeasureAfterCursor at the same index", () => {
    const dupScore = scoreWithVolta(10, 5, 7)
    const dupResult = duplicateMeasure(dupScore, 2)

    const insertScore = scoreWithVolta(10, 5, 7)
    const insertResult = insertMeasureAfterCursor(insertScore, { partId: "p1", measureIndex: 2, noteIndex: 0 })

    expect(dupResult.score.voltas).toEqual(insertResult.score.voltas)
  })

  it("duplicateMeasure resets repeat marks on the copy but keeps the source's", () => {
    let score = makeScore([makePart("p1", "S", 6)])
    score = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) =>
        i === 2 ? { ...mp, repeatStart: true, repeatEnd: true, repetitionCount: 3 } : mp
      ),
    }
    const result = duplicateMeasure(score, 2)
    expect(result.score.measureProperties[2]).toMatchObject({ repeatStart: true, repeatEnd: true, repetitionCount: 3 })
    expect(result.score.measureProperties[3]).toMatchObject({ repeatStart: false, repeatEnd: false, repetitionCount: null })
  })
})

// ── collapseMeasures structural guard — repeats and voltas ──────────────────

describe("collapseMeasures rejects repeat marks and volta overlap", () => {
  it("rejects a range containing a repeatStart", () => {
    let score = makeScore([makePart("p1", "S", 6)])
    score = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === 2 ? { ...mp, repeatStart: true } : mp)),
    }
    const result = collapseMeasures(score, 1, 3)
    expect(result.rejected).toBe("structural-event-in-range")
  })

  it("rejects a range containing a repeatEnd", () => {
    let score = makeScore([makePart("p1", "S", 6)])
    score = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === 2 ? { ...mp, repeatEnd: true } : mp)),
    }
    const result = collapseMeasures(score, 1, 3)
    expect(result.rejected).toBe("structural-event-in-range")
  })

  it("rejects a range overlapped by a volta", () => {
    let score = makeScore([makePart("p1", "S", 6)])
    score = { ...score, voltas: [{ id: "v1", startIndex: 2, endIndex: 4, text: "1." }] }
    const result = collapseMeasures(score, 0, 3)
    expect(result.rejected).toBe("structural-event-in-range")
  })

  it("still accepts a plain rest-only range with no repeat marks or voltas", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const result = collapseMeasures(score, 1, 3)
    expect(result.rejected).toBeUndefined()
  })
})

// ── collapseMeasures: key, meter and tempo changes only at the group's start ─

describe("collapseMeasures allows a key, meter or tempo change only at the group's start", () => {
  const KEY_CHANGE = { key: "G", tonicMode: "do" as const }

  function withKeyChangeAt(measureIndex: number) {
    const score = makeScore([makePart("p1", "S", 6)])
    return {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === measureIndex ? { ...mp, keyChange: KEY_CHANGE } : mp)),
    }
  }

  function tempoOnNote(score: ReturnType<typeof makeScore>, measureIndex: number, noteIndex: number): Annotation {
    const note = score.parts[0].measures[measureIndex].notes[noteIndex]
    return annotationAt(measureIndex, { type: "tempoChange", value: "90", italic: false, noteId: note.id })
  }

  it("accepts a key change on the first measure", () => {
    expect(collapseMeasures(withKeyChangeAt(1), 1, 3).rejected).toBeUndefined()
  })

  it("rejects a key change on a later measure", () => {
    expect(collapseMeasures(withKeyChangeAt(2), 1, 3).rejected).toBe("structural-event-in-range")
  })

  function withMeterChangeAt(measureIndex: number) {
    const score = makeScore([makePart("p1", "S", 6)])
    return {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === measureIndex ? { ...mp, timeSignatureChange: { numerator: 3, denominator: 4 } } : mp)),
    }
  }

  it("accepts a time signature change on the first measure", () => {
    expect(collapseMeasures(withMeterChangeAt(1), 1, 3).rejected).toBeUndefined()
  })

  it("rejects a time signature change on a later measure", () => {
    expect(collapseMeasures(withMeterChangeAt(3), 1, 3).rejected).toBe("structural-event-in-range")
  })

  it("accepts a tempo change on the first note of the first measure", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const withTempo = { ...score, annotations: [tempoOnNote(score, 1, 0)] }
    expect(collapseMeasures(withTempo, 1, 3).rejected).toBeUndefined()
  })

  it("rejects a tempo change later in the first measure", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const withTempo = { ...score, annotations: [tempoOnNote(score, 1, 1)] }
    expect(collapseMeasures(withTempo, 1, 3).rejected).toBe("structural-event-in-range")
  })

  it("rejects a tempo change on a later measure", () => {
    const score = makeScore([makePart("p1", "S", 6)])
    const withTempo = { ...score, annotations: [tempoOnNote(score, 2, 0)] }
    expect(collapseMeasures(withTempo, 1, 3).rejected).toBe("structural-event-in-range")
  })

  it("draws the key label band and the tempo mark on the collapsed block", () => {
    const score = withKeyChangeAt(1)
    const withTempo = { ...score, annotations: [tempoOnNote(score, 1, 0)] }
    const collapsed = collapseMeasures(withTempo, 1, 3).score
    const row = computeLayout(collapsed, 1000).pages[0].rows[0]
    const plain = computeLayout(collapseMeasures(makeScore([makePart("p1", "S", 6)]), 1, 3).score, 1000).pages[0].rows[0]
    // The tempo mark's system band is reserved on the block's row.
    expect(row.systemAnnotationTop).not.toBeNull()
    expect(plain.systemAnnotationTop).toBeNull()
    // The key label band is reserved too, exactly as it is for the same key change uncollapsed.
    const keyCollapsed = computeLayout(collapseMeasures(withKeyChangeAt(1), 1, 3).score, 1000).pages[0].rows[0]
    const keyExpanded = computeLayout(withKeyChangeAt(1), 1000).pages[0].rows[0]
    expect(keyCollapsed.labelBandTop).toBeLessThan(plain.labelBandTop)
    expect(keyCollapsed.labelBandTop).toBe(keyExpanded.labelBandTop)
  })
})

// ── anacrusis: partial bars ─────────────────────────────────────────────────

describe("partial bars (anacrusis)", () => {
  const HALF_BAR = { numerator: 2, denominator: 4 }

  function pickupScore() {
    const score = makeScore([makePart("p1", "S", 4)])
    const part = { ...score.parts[0], measures: score.parts[0].measures.map((m, i) => (i === 0 ? { notes: m.notes.slice(0, 2) } : m)) }
    return {
      ...score,
      parts: [part],
      measureProperties: score.measureProperties.map((mp, i) => (i === 0 ? { ...mp, partialLength: HALF_BAR } : mp)),
    }
  }

  it("collapse rejects a range containing a partial bar", () => {
    const result = collapseMeasures(pickupScore(), 0, 2)
    expect(result.rejected).toBe("structural-event-in-range")
  })

  it("collapse still accepts a range of full bars beside the pickup", () => {
    expect(collapseMeasures(pickupScore(), 1, 2).rejected).toBeUndefined()
  })

  it("duplicating a partial bar does not copy partialLength", () => {
    const score = pickupScore()
    const result = duplicateMeasure(score, 0)
    expect(result.score.measureProperties[1].partialLength).toBeNull()
    expect(result.score.parts[0].measures[1].notes).toHaveLength(2)
    const plan = computeLayout(result.score, 1000)
    expect([...plan.invalidMeasures]).toEqual(["p1:1"])
  })
})

// ── collapseMeasures — rehearsal marks and chords (v3.8) ─────────────────────

describe("collapseMeasures rejects a rehearsal mark inside the range, and chords", () => {
  const rehearsal = (measureIndex: number, value: string) => annotationAt(measureIndex, { type: "rehearsal", value, italic: false })
  const REHEARSAL_TOAST = "Can't collapse across rehearsal mark \"B\" (bar 12). Collapse each side separately."

  it("bars 9-16 with mark B on bar 12: rejected, score unchanged, toast names the mark and the bar", () => {
    const score = makeScore([makePart("p1", "S", 20)], { annotations: [rehearsal(11, "B")] })
    const result = collapseMeasures(score, 8, 8)
    expect(result.rejected).toBe("rehearsal")
    expect(result.blockingMark).toEqual({ value: "B", barNumber: 12 })
    expect(result.score).toBe(score)
    expect(collapseRejectMessage(result.rejected!, result.blockingMark)).toBe(REHEARSAL_TOAST)
  })

  it("the bar number follows a pickup (bar 0 is the pickup)", () => {
    const base = makeScore([makePart("p1", "S", 20)])
    const withPickup = setAnacrusis(base, { numerator: 1, denominator: 4 }).score
    const score = { ...withPickup, annotations: [rehearsal(12, "B")] }
    const result = collapseMeasures(score, 9, 8)
    expect(collapseRejectMessage(result.rejected!, result.blockingMark)).toBe(REHEARSAL_TOAST)
  })

  it("a mark on the range's first measure is allowed", () => {
    const score = makeScore([makePart("p1", "S", 20)], { annotations: [rehearsal(8, "A")] })
    const result = collapseMeasures(score, 8, 8)
    expect(result.rejected).toBeUndefined()
    expect(result.score.measureProperties[8]).toMatchObject({ collapsed: true, collapseGroupSize: 8 })
  })

  it("the last measure of the range counts as inside", () => {
    const score = makeScore([makePart("p1", "S", 20)], { annotations: [rehearsal(15, "C")] })
    expect(collapseMeasures(score, 8, 8).rejected).toBe("rehearsal")
  })

  it("a chord anywhere in an all-rest range is rejected, first measure included", () => {
    const chord = (measureIndex: number) => ({ id: `c${measureIndex}`, measureIndex, tickOffset: 0, text: "C" })
    for (const measureIndex of [8, 11, 15]) {
      const score = makeScore([makePart("p1", "S", 20)], { chords: [chord(measureIndex)] })
      const result = collapseMeasures(score, 8, 8)
      expect(result.rejected).toBe("chords")
      expect(result.score).toBe(score)
      expect(collapseRejectMessage(result.rejected!)).toMatch(/chords/)
    }
  })

  it("chords and marks outside the range do not block", () => {
    const score = makeScore([makePart("p1", "S", 20)], {
      annotations: [rehearsal(3, "A"), rehearsal(16, "B")],
      chords: [{ id: "c1", measureIndex: 7, tickOffset: 0, text: "C" }, { id: "c2", measureIndex: 16, tickOffset: 0, text: "F" }],
    })
    expect(collapseMeasures(score, 8, 8).rejected).toBeUndefined()
  })
})
