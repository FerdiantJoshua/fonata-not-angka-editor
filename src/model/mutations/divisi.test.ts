import { describe, it, expect } from "vitest"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { voiceLineCount } from "../accessors/access"
import { makeRest, makeDot } from "../accessors/note-factory"
import { makeTestScore } from "../test-helpers"
import { scoreSchema } from "../../io/score-schema"
import { setDivisiPitch, updateDivisiPitch, removeDivisiLine } from "./divisi"
import { replaceInPlaceAtCursor, replaceDurationAtCursor, toggleTiedOnNote } from "./entry"
import { deleteAtCursor, deleteSelection, cutSelection, buildClipboardPayload, pasteAtCursor } from "./clipboard-ops"
import { toggleTupletOnSelection } from "./tuplets"
import { duplicateMeasure } from "./measure-ops"
import type { Score, Note, Part } from "../types"

function makeNote(degree: Note["degree"], overrides: Partial<Note> = {}): Note {
  return {
    id: makeId(), type: "note", degree, octave: 1, accidental: null, duration: "quarter",
    voice: 1, tuplet: null, tied: false, articulations: [], ...overrides,
  }
}

function build(notes: Note[]): Score {
  const part: Part = {
    id: "s", name: "S", color: "var(--primary)", visible: true,
    measures: [{ notes }], lyricLines: [], hideEmptyVerses: false, hideWhenEmpty: false,
  }
  return makeTestScore([part])
}

const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
const notesOf = (score: Score) => score.parts[0].measures[0].notes

describe("setDivisiPitch", () => {
  it("creates line 2 with the host's octave and no accidental", () => {
    const score = build([makeNote(1, { octave: 1 })])
    const next = setDivisiPitch(score, cursor, 2, 3)
    expect(notesOf(next)[0].divisi).toEqual([{ degree: 3, octave: 1, accidental: null }])
  })

  it("replaces an existing line 2, keeping its octave and accidental", () => {
    let score = setDivisiPitch(build([makeNote(1)]), cursor, 2, 3)
    score = updateDivisiPitch(score, cursor, 2, { toggleAccidental: "flat" })
    score = setDivisiPitch(score, cursor, 2, 5)
    expect(notesOf(score)[0].divisi).toEqual([{ degree: 5, octave: 1, accidental: "flat" }])
  })

  it("creates line 3 once line 2 exists, and rejects it on an unsplit note", () => {
    const unsplit = build([makeNote(1)])
    expect(setDivisiPitch(unsplit, cursor, 3, 5)).toBe(unsplit)
    const two = setDivisiPitch(unsplit, cursor, 2, 3)
    const three = setDivisiPitch(two, cursor, 3, 5)
    expect(notesOf(three)[0].divisi?.map((p) => p.degree)).toEqual([3, 5])
  })

  it("rejects a rest, a dot, line 1 and line 4", () => {
    const score = build([makeRest("quarter"), makeDot("quarter"), makeNote(1)])
    expect(setDivisiPitch(score, cursor, 2, 3)).toBe(score)
    expect(setDivisiPitch(score, { ...cursor, noteIndex: 1 }, 2, 3)).toBe(score)
    expect(setDivisiPitch(score, { ...cursor, noteIndex: 2 }, 1, 3)).toBe(score)
    expect(setDivisiPitch(score, { ...cursor, noteIndex: 2 }, 4, 3)).toBe(score)
  })

  it("never changes duration, id or the bar's tick sum", () => {
    const score = build([makeNote(1), makeNote(2), makeRest("quarter"), makeRest("quarter")])
    const before = notesOf(score)
    const after = notesOf(setDivisiPitch(score, cursor, 2, 5))
    expect(after.map((n) => n.id)).toEqual(before.map((n) => n.id))
    expect(after.map((n) => n.duration)).toEqual(before.map((n) => n.duration))
    expect(after.reduce((sum, n) => sum + noteTicks(n), 0)).toBe(before.reduce((sum, n) => sum + noteTicks(n), 0))
  })
})

describe("updateDivisiPitch", () => {
  const split = () => {
    const score = setDivisiPitch(build([makeNote(1)]), cursor, 2, 3)
    return setDivisiPitch(score, cursor, 3, 5)
  }

  it("shifts the octave of one line only", () => {
    const note = notesOf(updateDivisiPitch(split(), cursor, 2, { octaveDelta: -1 }))[0]
    expect(note.divisi?.map((p) => p.octave)).toEqual([0, 1])
    expect(note.octave).toBe(1)
  })

  it("toggles an accidental on one line only, and toggles it off again", () => {
    const on = updateDivisiPitch(split(), cursor, 3, { toggleAccidental: "sharp" })
    expect(notesOf(on)[0].divisi?.map((p) => p.accidental)).toEqual([null, "sharp"])
    expect(notesOf(on)[0].accidental).toBeNull()
    const off = updateDivisiPitch(on, cursor, 3, { toggleAccidental: "sharp" })
    expect(notesOf(off)[0].divisi?.map((p) => p.accidental)).toEqual([null, null])
  })

  it("rejects a line that does not exist", () => {
    const unsplit = build([makeNote(1)])
    expect(updateDivisiPitch(unsplit, cursor, 2, { octaveDelta: 1 })).toBe(unsplit)
  })
})

describe("removeDivisiLine", () => {
  it("removing the middle line moves the lower line up", () => {
    let score = setDivisiPitch(build([makeNote(1)]), cursor, 2, 3)
    score = setDivisiPitch(score, cursor, 3, 5)
    const next = removeDivisiLine(score, cursor, 2)
    expect(notesOf(next)[0].divisi?.map((p) => p.degree)).toEqual([5])
    expect(voiceLineCount(notesOf(next)[0])).toBe(2)
  })

  it("removing the last entry deletes the field", () => {
    const score = setDivisiPitch(build([makeNote(1)]), cursor, 2, 3)
    expect("divisi" in notesOf(removeDivisiLine(score, cursor, 2))[0]).toBe(false)
  })

  it("rejects line 1 and a missing line", () => {
    const score = build([makeNote(1)])
    expect(removeDivisiLine(score, cursor, 1)).toBe(score)
    expect(removeDivisiLine(score, cursor, 2)).toBe(score)
  })
})

describe("withoutDivisi on every note → rest/dot path", () => {
  const splitScore = () => setDivisiPitch(build([makeNote(1), makeNote(2)]), cursor, 2, 3)

  function expectCleanAndValid(score: Score) {
    expect(notesOf(score).some((n) => n.type !== "note" && "divisi" in n)).toBe(false)
    expect(scoreSchema.safeParse(score).success).toBe(true)
  }

  it("replaceInPlaceAtCursor to a rest or dot strips divisi", () => {
    const toRest = replaceInPlaceAtCursor(splitScore(), cursor, (n) => ({ ...n, type: "rest", degree: null }))
    expect(notesOf(toRest.score)[0].type).toBe("rest")
    expectCleanAndValid(toRest.score)
    const toDot = replaceInPlaceAtCursor(splitScore(), cursor, (n) => ({ ...n, type: "dot", degree: null }))
    expectCleanAndValid(toDot.score)
  })

  it("replaceInPlaceAtCursor keeping type note keeps divisi (pitch replace on line 1)", () => {
    const next = replaceInPlaceAtCursor(splitScore(), cursor, (n) => ({ ...n, degree: 6 }))
    expect(notesOf(next.score)[0].divisi).toHaveLength(1)
  })

  it("deleteAtCursor strips divisi", () => {
    expectCleanAndValid(deleteAtCursor(splitScore(), cursor).score)
  })

  it("range delete and cut strip divisi", () => {
    const score = splitScore()
    const ids = notesOf(score).map((n) => n.id)
    expectCleanAndValid(deleteSelection(score, "s", ids).score)
    expectCleanAndValid(cutSelection(score, "s", ids).score)
  })

  it("leaves the input score untouched, so undo restores the split pitches", () => {
    const score = splitScore()
    deleteAtCursor(score, cursor)
    expect(notesOf(score)[0].divisi).toHaveLength(1)
  })
})

describe("paths that keep divisi", () => {
  const SPLIT = [{ degree: 3 as const, octave: 1, accidental: "flat" as const }]
  const fresh = () => build([makeNote(1, { divisi: SPLIT }), makeNote(2), makeNote(3), makeNote(4)])

  it("duration replace", () => {
    for (const duration of ["eighth", "half", "whole"] as const) {
      const next = replaceDurationAtCursor(fresh(), cursor, duration)
      expect(notesOf(next.score)[0].divisi).toEqual(SPLIT)
    }
  })

  it("tie toggle", () => {
    expect(notesOf(toggleTiedOnNote(fresh(), cursor))[0].divisi).toEqual(SPLIT)
  })

  it("tuplet apply and remove", () => {
    const score = fresh()
    const applied = toggleTupletOnSelection(score, [notesOf(score)[0].id], "s", 3)
    expect(applied.rejected).toBeUndefined()
    expect(notesOf(applied.score)[0].divisi).toEqual(SPLIT)
    const removed = toggleTupletOnSelection(applied.score, [notesOf(applied.score)[0].id], "s", 3)
    expect(removed.rejected).toBeUndefined()
    expect(notesOf(removed.score)[0].divisi).toEqual(SPLIT)
  })

  it("copy → paste and cut → paste", () => {
    const score = fresh()
    const ids = [notesOf(score)[0].id]
    const payload = buildClipboardPayload(score, "s", ids)
    const pasted = pasteAtCursor(score, { ...cursor, noteIndex: 2 }, payload)
    expect(pasted.rejected).toBeUndefined()
    expect(notesOf(pasted.score)[2].divisi).toEqual(SPLIT)
    expect(scoreSchema.safeParse(pasted.score).success).toBe(true)

    const cut = cutSelection(score, "s", ids)
    const pastedAfterCut = pasteAtCursor(cut.score, { ...cursor, noteIndex: 2 }, payload)
    expect(notesOf(pastedAfterCut.score)[2].divisi).toEqual(SPLIT)
  })

  it("duplicate measure", () => {
    const next = duplicateMeasure(fresh(), 0).score
    expect(next.parts[0].measures[1].notes[0].divisi).toEqual(SPLIT)
  })
})
