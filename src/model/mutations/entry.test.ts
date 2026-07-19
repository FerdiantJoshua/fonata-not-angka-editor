import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { insertNoteAtCursor, insertRestAtCursor } from "./entry"
import type { Score, Part, Note, Duration } from "../types"

function makeNote(degree: Note["degree"], duration: Duration = "quarter"): Note {
  return {
    id: makeId(),
    type: "note",
    degree,
    octave: 0,
    accidental: null,
    duration,
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }
}

function makePartWithNotes(id: string, name: string, notes: Note[]): Part {
  const measure = createMeasure(0, { numerator: 4, denominator: 4 }, "final")
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: [{ ...measure, notes }],
    lyricLines: [],
  }
}

function makeScore(parts: Part[]): Score {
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
  }
}

function totalTicks(notes: Note[]): number {
  return notes.reduce((sum, n) => sum + noteTicks(n), 0)
}

describe("insertNoteAtCursor / insertRestAtCursor — entering content inside an existing tuplet group", () => {
  // A 1-beat triplet built from 3 real eighth notes (the "3 non-rest notes" shape the
  // user described), ratio {actual:3, normal:2}, followed by an untouched quarter note.
  function buildTripletFixture() {
    const ratio = { actual: 3, normal: 2 }
    const notes = [
      { ...makeNote(1, "eighth"), tuplet: { position: "start" as const, ratio } },
      { ...makeNote(2, "eighth"), tuplet: { position: "middle" as const, ratio } },
      { ...makeNote(3, "eighth"), tuplet: { position: "end" as const, ratio } },
      makeNote(4),
    ]
    return makeScore([makePartWithNotes("s", "S", notes)])
  }

  it("typing a sixteenth onto the 1st triplet member splits it into 2 sixteenths, leaving the 2nd/3rd members untouched (the user's exact reported case)", () => {
    const score = buildTripletFixture()
    const before = score.parts[0].measures[0].notes.slice(0, 3)
    expect(before.every((n) => n.duration === "eighth" && n.tuplet !== null)).toBe(true)
    const ratio = before[0].tuplet!.ratio

    const result = insertNoteAtCursor(
      score,
      { partId: "s", measureIndex: 0, noteIndex: 0 },
      { degree: 6, duration: "sixteenth", octave: 0, accidental: null, articulations: [] },
    )
    expect(result.warning).toBeUndefined()
    const notes = result.score.parts[0].measures[0].notes
    // 4 members now inside the tuplet (2 sixteenths + the original 2nd/3rd) + the
    // untouched follow-on note outside the group = 5 total (was 4).
    const group = notes.slice(0, 4)
    expect(group.map((n) => ({ type: n.type, degree: n.degree, duration: n.duration }))).toEqual([
      { type: "note", degree: 6, duration: "sixteenth" },
      { type: "rest", degree: null, duration: "sixteenth" },
      { type: "note", degree: 2, duration: "eighth" },
      { type: "note", degree: 3, duration: "eighth" },
    ])
    expect(group.every((n) => n.tuplet?.ratio)).toBeTruthy()
    expect(group.map((n) => n.tuplet?.ratio)).toEqual([ratio, ratio, ratio, ratio])
    expect(group.map((n) => n.tuplet?.position)).toEqual(["start", "middle", "middle", "end"])
    // The group's own written-tick total (and therefore its real-time span) is unchanged.
    expect(totalTicks(notes)).toBe(totalTicks(score.parts[0].measures[0].notes))
    // Follow-on note outside the group is untouched, now shifted one slot right.
    expect(notes[4]).toMatchObject({ degree: 4, tuplet: null })
    expect(result.newCursor).toEqual({ partId: "s", measureIndex: 0, noteIndex: 1 })
  })

  it("entering a rest inside the group behaves the same way (mini-measure consumption, group-scoped)", () => {
    const score = buildTripletFixture()
    const result = insertRestAtCursor(score, { partId: "s", measureIndex: 0, noteIndex: 1 }, "sixteenth")
    expect(result.warning).toBeUndefined()
    const notes = result.score.parts[0].measures[0].notes
    const group = notes.slice(0, 4)
    expect(group.map((n) => ({ type: n.type, duration: n.duration }))).toEqual([
      { type: "note", duration: "eighth" },
      { type: "rest", duration: "sixteenth" },
      { type: "rest", duration: "sixteenth" },
      { type: "note", duration: "eighth" },
    ])
    expect(totalTicks(notes)).toBe(totalTicks(score.parts[0].measures[0].notes))
  })

  it("rejects an entry that needs more room than remains in the group (tuplet-overflow)", () => {
    const score = buildTripletFixture()
    // Only 1 member (eighth = 60 written ticks) remains from the last member onward;
    // a quarter (120 ticks) doesn't fit and there's nothing beyond the group to consume.
    const result = insertNoteAtCursor(
      score,
      { partId: "s", measureIndex: 0, noteIndex: 2 },
      { degree: 6, duration: "quarter", octave: 0, accidental: null, articulations: [] },
    )
    expect(result.warning?.type).toBe("tuplet-overflow")
    expect(result.score).toBe(score)
  })

  it("an entry needing more room than one member can consume subsequent members within the group", () => {
    const score = buildTripletFixture()
    // A quarter (120 ticks) typed at the 1st member (60 ticks) consumes into the 2nd
    // member (60 more) too — exactly like placeSequence consuming forward in a measure.
    const result = insertNoteAtCursor(
      score,
      { partId: "s", measureIndex: 0, noteIndex: 0 },
      { degree: 6, duration: "quarter", octave: 0, accidental: null, articulations: [] },
    )
    expect(result.warning).toBeUndefined()
    const notes = result.score.parts[0].measures[0].notes
    const group = notes.slice(0, 2)
    expect(group.map((n) => ({ type: n.type, degree: n.degree, duration: n.duration }))).toEqual([
      { type: "note", degree: 6, duration: "quarter" },
      { type: "note", degree: 3, duration: "eighth" },
    ])
    expect(group.map((n) => n.tuplet?.position)).toEqual(["start", "end"])
    expect(totalTicks(notes)).toBe(totalTicks(score.parts[0].measures[0].notes))
  })
})
