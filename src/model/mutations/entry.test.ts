import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { insertNoteAtCursor, insertRestAtCursor, replaceInPlaceAtCursor, replaceDurationAtCursor } from "./entry"
import { makeRest } from "../accessors/note-factory"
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
      { degree: 6, duration: "sixteenth", octave: 0 },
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
      { degree: 6, duration: "quarter", octave: 0 },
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
      { degree: 6, duration: "quarter", octave: 0 },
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

describe("replaceInPlaceAtCursor — select-mode pitch replace", () => {
  it("keeps duration/tuplet/voice, replaces pitch identity, and leaves the cursor unchanged", () => {
    const ratio = { actual: 3, normal: 2 }
    const notes = [
      { ...makeNote(1, "eighth"), tuplet: { position: "start" as const, ratio }, tied: true, articulations: ["accent" as const] },
      makeNote(2, "quarter"),
    ]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceInPlaceAtCursor(score, cursor, (existing) => ({
      ...existing,
      id: "new-id",
      type: "note",
      degree: 5,
    }))
    expect(result.newCursor).toEqual(cursor)
    const replaced = result.score.parts[0].measures[0].notes[0]
    expect(replaced.degree).toBe(5)
    expect(replaced.duration).toBe("eighth")
    expect(replaced.tuplet).toEqual({ position: "start", ratio })
    expect(replaced.tied).toBe(true)
    expect(replaced.articulations).toEqual(["accent"])
  })

  it("replaces a note with a rest of the same slot duration (the 0 key)", () => {
    const notes = [makeNote(1, "eighth")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceInPlaceAtCursor(score, cursor, (existing) => ({
      ...existing,
      id: "new-id",
      type: "rest",
      degree: null,
      accidental: null,
      articulations: [],
      tied: false,
    }))
    const replaced = result.score.parts[0].measures[0].notes[0]
    expect(replaced.type).toBe("rest")
    expect(replaced.duration).toBe("eighth")
    expect(result.newCursor).toEqual(cursor)
  })
})

describe("replaceDurationAtCursor — select-mode duration re-place", () => {
  it("lengthens a note, consuming the following note, and keeps the cursor at the same index", () => {
    // [eighth, eighth, eighth, eighth] = 1 beat; re-place slot 0 as a quarter (2 eighths).
    const notes = [makeNote(1, "eighth"), makeNote(2, "eighth"), makeNote(3, "eighth"), makeNote(4, "eighth")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceDurationAtCursor(score, cursor, "quarter")
    expect(result.warning).toBeUndefined()
    const resultNotes = result.score.parts[0].measures[0].notes
    expect(resultNotes[0]).toMatchObject({ degree: 1, duration: "quarter" })
    expect(resultNotes[1]).toMatchObject({ degree: 3, duration: "eighth" })
    expect(resultNotes[2]).toMatchObject({ degree: 4, duration: "eighth" })
    expect(result.newCursor).toEqual(cursor)
  })

  it("shortens a note and rest-fills the remainder", () => {
    const notes = [makeNote(1, "quarter"), makeNote(2, "quarter"), makeNote(3, "quarter"), makeNote(4, "quarter")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceDurationAtCursor(score, cursor, "eighth")
    expect(result.warning).toBeUndefined()
    const resultNotes = result.score.parts[0].measures[0].notes
    expect(resultNotes[0]).toMatchObject({ type: "note", degree: 1, duration: "eighth" })
    expect(resultNotes[1]).toMatchObject({ type: "rest", duration: "eighth" })
    expect(resultNotes[2]).toMatchObject({ degree: 2, duration: "quarter" })
    expect(result.newCursor).toEqual(cursor)
  })

  it("preserves accidental/articulation/tied identity across the re-place", () => {
    const notes = [
      { ...makeNote(1, "quarter"), accidental: "sharp" as const, tied: true, articulations: ["staccato" as const] },
      makeNote(2, "quarter"),
    ]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceDurationAtCursor(score, cursor, "eighth")
    const replaced = result.score.parts[0].measures[0].notes[0]
    expect(replaced.accidental).toBe("sharp")
    expect(replaced.tied).toBe(true)
    expect(replaced.articulations).toEqual(["staccato"])
  })

  it("is a no-op with a warning when the cursor is on a dot slot", () => {
    const notes = [makeNote(1, "quarter"), { ...makeRest("quarter"), type: "dot" as const }]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 1 }
    const result = replaceDurationAtCursor(score, cursor, "eighth")
    expect(result.warning?.type).toBe("dot-split")
    expect(result.score).toBe(score)
    expect(result.newCursor).toEqual(cursor)
  })

  it("re-places a rest at cursor with a rest of the new duration", () => {
    const notes = [makeRest("quarter"), makeRest("quarter"), makeRest("quarter"), makeRest("quarter")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceDurationAtCursor(score, cursor, "eighth")
    const resultNotes = result.score.parts[0].measures[0].notes
    expect(resultNotes[0]).toMatchObject({ type: "rest", duration: "eighth" })
    expect(resultNotes[1]).toMatchObject({ type: "rest", duration: "eighth" })
    expect(result.newCursor).toEqual(cursor)
  })

  it("re-places a tuplet member within its own group (mini-measure), cursor unchanged", () => {
    const ratio = { actual: 3, normal: 2 }
    const notes = [
      { ...makeNote(1, "eighth"), tuplet: { position: "start" as const, ratio } },
      { ...makeNote(2, "eighth"), tuplet: { position: "middle" as const, ratio } },
      { ...makeNote(3, "eighth"), tuplet: { position: "end" as const, ratio } },
    ]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }
    const result = replaceDurationAtCursor(score, cursor, "sixteenth")
    expect(result.warning).toBeUndefined()
    const resultNotes = result.score.parts[0].measures[0].notes
    expect(resultNotes[0]).toMatchObject({ degree: 1, duration: "sixteenth", tuplet: { position: "start", ratio } })
    expect(resultNotes[1]).toMatchObject({ type: "rest", duration: "sixteenth" })
    expect(result.newCursor).toEqual(cursor)
  })

  it("keeps the cursor note's own id on both a shorten (split) and a same-shape duration change — lyrics/annotations/slurs stay attached", () => {
    const notes = [makeNote(1, "quarter"), makeNote(2, "quarter"), makeNote(3, "quarter"), makeNote(4, "quarter")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const originalId = notes[0].id
    const cursor = { partId: "s", measureIndex: 0, noteIndex: 0 }

    const shortened = replaceDurationAtCursor(score, cursor, "eighth")
    expect(shortened.score.parts[0].measures[0].notes[0].id).toBe(originalId)

    const sameShape = replaceDurationAtCursor(score, cursor, "quarter")
    expect(sameShape.score.parts[0].measures[0].notes[0].id).toBe(originalId)
  })
})
