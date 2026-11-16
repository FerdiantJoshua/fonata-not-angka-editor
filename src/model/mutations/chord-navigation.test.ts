import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "../accessors/ticks"
import { chordSlotStep, nearestChordSlot, chordCursorNotePosition } from "./navigation"
import { copyChords, pasteChords } from "./clipboard-ops"
import { collapseMeasures } from "./measure-ops"
import { getClipboard, getChordClipboard, setClipboard } from "../clipboard"
import type { ChordSymbol, Note, Score } from "../types"

const QUARTER = CHORD_TICKS_PER_QUARTER
const at = (measureIndex: number, beat: number) => ({ measureIndex, tickOffset: (beat - 1) * QUARTER })

function chord(id: string, measureIndex: number, beat: number, text: string): ChordSymbol {
  return { id, ...at(measureIndex, beat), text }
}

const scoreOf = (measureCount: number, chords: ChordSymbol[] = []): Score =>
  makeTestScore([makeTestPart("s", "S", measureCount)], { chords })

describe("chordSlotStep", () => {
  it("moves one slot inside a measure", () => {
    const score = scoreOf(2)
    expect(chordSlotStep(score, at(0, 1), "next")).toEqual(at(0, 2))
    expect(chordSlotStep(score, at(0, 3), "prev")).toEqual(at(0, 2))
  })

  it("crosses into the next and the previous measure", () => {
    const score = scoreOf(3)
    expect(chordSlotStep(score, at(1, 4), "next")).toEqual(at(2, 1))
    expect(chordSlotStep(score, at(2, 1), "prev")).toEqual(at(1, 4))
  })

  it("skips a collapsed block in both directions", () => {
    const collapsed = collapseMeasures(scoreOf(5), 1, 3)
    expect(collapsed.rejected).toBeUndefined()
    expect(chordSlotStep(collapsed.score, at(0, 4), "next")).toEqual(at(4, 1))
    expect(chordSlotStep(collapsed.score, at(4, 1), "prev")).toEqual(at(0, 4))
  })

  it("stops at the score's last and first slot, returning the same position object", () => {
    const score = scoreOf(2)
    const last = at(1, 4)
    const first = at(0, 1)
    expect(chordSlotStep(score, last, "next")).toBe(last)
    expect(chordSlotStep(score, first, "prev")).toBe(first)
  })

  it("stops on an orphaned chord's slot, and skips it once the chord is gone", () => {
    const orphan = { id: "c1", measureIndex: 0, tickOffset: QUARTER / 2, text: "F" }
    const score = scoreOf(1, [orphan])
    expect(chordSlotStep(score, at(0, 1), "next")).toEqual({ measureIndex: 0, tickOffset: QUARTER / 2 })
    const cleared = { ...score, chords: [] }
    expect(chordSlotStep(cleared, at(0, 1), "next")).toEqual(at(0, 2))
    // Still works from the position that just stopped being a slot.
    expect(chordSlotStep(cleared, { measureIndex: 0, tickOffset: QUARTER / 2 }, "next")).toEqual(at(0, 2))
  })
})

describe("nearestChordSlot", () => {
  it("keeps a position that is a slot, and snaps a non-slot tick back to the slot before it", () => {
    const score = scoreOf(2)
    expect(nearestChordSlot(score, at(1, 3))).toEqual(at(1, 3))
    expect(nearestChordSlot(score, { measureIndex: 1, tickOffset: QUARTER + 5 })).toEqual(at(1, 2))
  })

  it("leaves a collapsed block for the nearest slot after it", () => {
    const collapsed = collapseMeasures(scoreOf(4), 0, 2).score
    expect(nearestChordSlot(collapsed, at(0, 1))).toEqual(at(2, 1))
  })
})

describe("chordCursorNotePosition", () => {
  // Soprano: note + dot (a half note), then two quarters. Alto: four quarters.
  function holdScore(): Score {
    const soprano = makeTestPart("s", "S", 1)
    const dot: Note = { ...soprano.measures[0].notes[1], type: "dot" }
    soprano.measures[0] = { notes: [{ ...soprano.measures[0].notes[0], type: "note", degree: 1 }, dot, ...soprano.measures[0].notes.slice(2)] }
    const alto = makeTestPart("a", "A", 1)
    alto.measures[0] = { notes: [alto.measures[0].notes[0], { ...alto.measures[0].notes[1], duration: "eighth" }, { ...alto.measures[0].notes[1], id: "extra", duration: "eighth" }, ...alto.measures[0].notes.slice(2)] }
    return makeTestScore([soprano, alto])
  }

  it("the soprano's cursor stays on its held note while the chord cursor is on an alto-only slot", () => {
    const score = holdScore()
    const altoOnly = { measureIndex: 0, tickOffset: QUARTER + QUARTER / 2 }
    expect(chordCursorNotePosition(score, "s", altoOnly)).toEqual({ partId: "s", measureIndex: 0, noteIndex: 1 })
    expect(chordCursorNotePosition(score, "a", altoOnly)).toEqual({ partId: "a", measureIndex: 0, noteIndex: 2 })
  })

  it("lands on the note that starts on the slot", () => {
    expect(chordCursorNotePosition(holdScore(), "s", at(0, 3))).toEqual({ partId: "s", measureIndex: 0, noteIndex: 2 })
  })
})

describe("chord clipboard ops", () => {
  const source = () => scoreOf(3, [chord("c1", 0, 1, "C"), chord("c3", 0, 3, "F"), chord("c4", 0, 4, "G")])

  it("copies one entry per slot, null for a slot without a chord", () => {
    expect(copyChords(source(), at(0, 1), at(0, 4))).toEqual({ kind: "chords", entries: ["C", null, "F", "G"] })
    expect(copyChords(source(), at(0, 4), at(0, 1)).entries).toEqual(["C", null, "F", "G"])
  })

  it("pastes slot for slot: a text overwrites, a null clears", () => {
    const target = { ...source(), chords: [...source().chords, chord("old1", 2, 1, "Am"), chord("old2", 2, 2, "Dm")] }
    const pasted = pasteChords(target, at(2, 1), { kind: "chords", entries: ["C", null, "F", "G"] })
    const inMeasure2 = pasted.score.chords.filter((entry) => entry.measureIndex === 2)
    expect(inMeasure2.map((entry) => [entry.tickOffset / QUARTER + 1, entry.text])).toEqual([[1, "C"], [3, "F"], [4, "G"]])
    expect(inMeasure2[0].id).toBe("old1")   // replaced in place
    expect(pasted.end).toEqual(at(2, 4))
  })

  it("stops at the score's last slot", () => {
    const pasted = pasteChords(scoreOf(1), at(0, 3), { kind: "chords", entries: ["C", "F", "G", "Am", "Dm"] })
    expect(pasted.score.chords.map((entry) => entry.text)).toEqual(["C", "F"])
    expect(pasted.end).toEqual(at(0, 4))
  })

  it("an empty clipboard changes nothing", () => {
    const score = source()
    expect(pasteChords(score, at(1, 1), { kind: "chords", entries: [] }).score).toBe(score)
  })

  it("a chord copy leaves the note / lyric clipboard untouched", () => {
    const lyricRun = { kind: "lyrics" as const, entries: [{ text: "la", connector: "none" as const }] }
    setClipboard(lyricRun)
    setClipboard(copyChords(source(), at(0, 1), at(0, 1)))
    expect(getClipboard()).toBe(lyricRun)
    expect(getChordClipboard()).toEqual({ kind: "chords", entries: ["C"] })
  })
})
