import { describe, it, expect } from "vitest"
import { makeId } from "../accessors/id"
import { makeRest, makeDot } from "../accessors/note-factory"
import { makeTestScore } from "../test-helpers"
import { shiftOctaveOnNote, shiftOctaveOnRange } from "./entry"
import { updateDivisiPitch } from "./divisi"
import type { Note, Part, Score } from "../types"

function makeNote(degree: Note["degree"], octave: number, overrides: Partial<Note> = {}): Note {
  return {
    id: makeId(), type: "note", degree, octave, accidental: null, duration: "quarter",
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

describe("single-note octave shift", () => {
  it("raises a note above the limit instead of pulling it to 4", () => {
    expect(notesOf(shiftOctaveOnNote(build([makeNote(1, 6)]), cursor, 1))[0].octave).toBe(7)
  })
  it("lowers a note above the limit by one octave", () => {
    expect(notesOf(shiftOctaveOnNote(build([makeNote(1, 6)]), cursor, -1))[0].octave).toBe(5)
  })
  it("still clamps a note at the limit", () => {
    expect(notesOf(shiftOctaveOnNote(build([makeNote(1, 4)]), cursor, 1))[0].octave).toBe(4)
  })
  it("applies the same rules to a voice line 2 pitch", () => {
    const divisi = (octave: number) => build([makeNote(1, 0, { divisi: [{ degree: 3, octave, accidental: null }] })])
    const shift = (octave: number, delta: 1 | -1) =>
      notesOf(updateDivisiPitch(divisi(octave), cursor, 2, { octaveDelta: delta }))[0].divisi![0].octave
    expect(shift(6, 1)).toBe(7)
    expect(shift(6, -1)).toBe(5)
    expect(shift(4, 1)).toBe(4)
  })
})

describe("shiftOctaveOnRange", () => {
  it("moves a range rigidly", () => {
    const notes = [makeNote(5, 0), makeNote(1, 1), makeNote(3, -1)]
    const result = shiftOctaveOnRange(build(notes), "s", notes.map((note) => note.id), -1)
    if ("error" in result) throw new Error(result.error)
    expect(notesOf(result.score).map((note) => note.octave)).toEqual([-1, 0, -2])
  })

  it("moves divisi pitches with their host and leaves rests and dots alone", () => {
    const notes = [
      makeNote(5, 0, { divisi: [{ degree: 3, octave: 0, accidental: null }] }),
      makeDot("quarter"),
      makeRest("quarter"),
    ]
    const result = shiftOctaveOnRange(build(notes), "s", notes.map((note) => note.id), 1)
    if ("error" in result) throw new Error(result.error)
    const shifted = notesOf(result.score)
    expect(shifted[0].octave).toBe(1)
    expect(shifted[0].divisi![0].octave).toBe(1)
    expect(shifted[1]).toEqual(notes[1])
    expect(shifted[2]).toEqual(notes[2])
  })

  it("is blocked when a note would pass the limit", () => {
    const notes = [makeNote(5, 4), makeNote(1, 0)]
    const score = build(notes)
    const result = shiftOctaveOnRange(score, "s", notes.map((note) => note.id), 1)
    expect("error" in result).toBe(true)
    expect(notesOf(score)).toEqual(notes)
  })

  it("is blocked by a divisi pitch at the limit", () => {
    const notes = [makeNote(5, 0, { divisi: [{ degree: 3, octave: -4, accidental: null }] })]
    const result = shiftOctaveOnRange(build(notes), "s", notes.map((note) => note.id), -1)
    expect("error" in result).toBe(true)
  })

  it("lets an out-of-range note move back", () => {
    const notes = [makeNote(5, 6), makeNote(1, 0)]
    const result = shiftOctaveOnRange(build(notes), "s", notes.map((note) => note.id), -1)
    if ("error" in result) throw new Error(result.error)
    expect(notesOf(result.score).map((note) => note.octave)).toEqual([5, -1])
  })
})
