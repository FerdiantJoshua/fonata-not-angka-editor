import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { makeId } from "../accessors/id"
import { makeRest } from "../accessors/note-factory"
import { noteTicks } from "../accessors/ticks"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { toggleTupletOnSelection } from "./tuplets"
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

function makePartWithNotes(id: string, name: string, notes: Note[], timeSignature = { numerator: 4, denominator: 4 }): Part {
  const measure = createMeasure(0, timeSignature, "final")
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: [{ ...measure, notes }],
    lyricLines: [],
    hideEmptyVerses: false,
  }
}

function makeScore(parts: Part[], timeSignature = { numerator: 4, denominator: 4 }): Score {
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
    timeSignature,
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
  }
}

function totalTicks(notes: Note[]): number {
  return notes.reduce((sum, n) => sum + noteTicks(n), 0)
}

describe("toggleTupletOnSelection — apply", () => {
  it("a single selected quarter note becomes a triplet of eighth notes: original + 2 rests", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const result = toggleTupletOnSelection(score, [notes[0].id], "s", 3)
    expect(result.rejected).toBeUndefined()

    const newNotes = result.score.parts[0].measures[0].notes
    const tuplet = newNotes.slice(0, 3)
    expect(tuplet.every((n) => n.duration === "eighth")).toBe(true)
    expect(tuplet.map((n) => n.tuplet?.position)).toEqual(["start", "middle", "end"])
    expect(tuplet.every((n) => n.tuplet?.ratio.actual === 3 && n.tuplet?.ratio.normal === 2)).toBe(true)
    expect(tuplet[0].type).toBe("note")
    expect(tuplet[0].degree).toBe(1)
    expect(tuplet[1].type).toBe("rest")
    expect(tuplet[2].type).toBe("rest")

    // Total ticks preserved (the tuplet occupies exactly the original 1-beat slot).
    expect(totalTicks(newNotes)).toBe(480)
    expect(newNotes[3].degree).toBe(2) // untouched follow-on note
  })

  it("selecting 2 quarter notes for a triplet produces 3 quarter members: 2 original + 1 rest", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const result = toggleTupletOnSelection(score, [notes[0].id, notes[1].id], "s", 3)
    expect(result.rejected).toBeUndefined()

    const newNotes = result.score.parts[0].measures[0].notes
    const tuplet = newNotes.slice(0, 3)
    expect(tuplet.every((n) => n.duration === "quarter")).toBe(true)
    expect(tuplet.map((n) => n.type)).toEqual(["note", "note", "rest"])
    expect(tuplet.map((n) => n.degree)).toEqual([1, 2, null])
    expect(totalTicks(newNotes)).toBe(480)
  })

  it("selecting rests is allowed — an all-rest bar can be tupled", () => {
    const measure = createMeasure(0, { numerator: 4, denominator: 4 }, "final")
    const score = makeScore([{ id: "s", name: "S", color: "var(--primary)", visible: true, measures: [measure], lyricLines: [], hideEmptyVerses: false }])
    const restId = measure.notes[0].id
    const result = toggleTupletOnSelection(score, [restId], "s", 3)
    expect(result.rejected).toBeUndefined()
    const tuplet = result.score.parts[0].measures[0].notes.slice(0, 3)
    expect(tuplet.every((n) => n.type === "rest" && n.duration === "eighth")).toBe(true)
  })

  it("selecting exactly the tuplet's member count succeeds — all members real, no auto-rest, no warning", () => {
    // 6/8 time (beat = eighth). A quarter + an eighth (180 ticks = 3 beats) selected for a
    // duplet (actual:2, normal:3): 180/3 = 60 = eighth, an exact fit with no room left for
    // an auto-rest — both selected notes become real duplet members.
    const notes = [makeNote(1, "quarter"), makeNote(2, "eighth"), makeNote(3)]
    const score = makeScore([makePartWithNotes("s", "S", notes)], { numerator: 6, denominator: 8 })
    const result = toggleTupletOnSelection(score, [notes[0].id, notes[1].id], "s", 2)
    expect(result.rejected).toBeUndefined()
    expect(result.warning).toBeUndefined()
    const tuplet = result.score.parts[0].measures[0].notes.slice(0, 2)
    expect(tuplet.every((n) => n.type === "note" && n.duration === "eighth" && n.tuplet !== null)).toBe(true)
    expect(tuplet.map((n) => n.degree)).toEqual([1, 2])
  })

  it("over-selection (more notes than the tuplet has slots for) still succeeds, dropping the extras with a warning", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    // Duplet has only 2 slots; selecting all 3 drops the 3rd.
    const result = toggleTupletOnSelection(score, [notes[0].id, notes[1].id, notes[2].id], "s", 2)
    expect(result.rejected).toBeUndefined()
    expect(result.warning).toEqual({ type: "too-many-notes", message: expect.stringContaining("dropped") })
    const tuplet = result.score.parts[0].measures[0].notes.slice(0, 2)
    expect(tuplet.map((n) => n.degree)).toEqual([1, 2])
    expect(tuplet.every((n) => n.tuplet?.ratio.actual === 2)).toBe(true)
  })

  it("rejects a selection that isn't a whole number of beats", () => {
    const notes = [makeNote(1, "eighth"), makeNote(2, "eighth"), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const result = toggleTupletOnSelection(score, [notes[0].id], "s", 3)
    expect(result.rejected).toBe("not-beat-multiple")
  })

  it("rejects a selection whose derived member duration isn't representable", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4), makeNote(5)]
    const score = makeScore([makePartWithNotes("s", "S", notes, { numerator: 5, denominator: 4 })])
    // 3 quarters / normal=4 = 90 ticks, not a representable duration.
    const result = toggleTupletOnSelection(score, [notes[0].id, notes[1].id, notes[2].id], "s", 5)
    expect(result.rejected).toBe("invalid-member-duration")
  })

  it("rejects a selection containing a sustain dot", () => {
    const part = makePartWithNotes("s", "S", [])
    const head = makeNote(1)
    const dot: Note = { ...head, id: makeId(), type: "dot" }
    part.measures[0] = { ...part.measures[0], notes: [head, dot, makeNote(2), makeNote(3)] }
    const score = makeScore([part])
    const result = toggleTupletOnSelection(score, [head.id, dot.id], "s", 3)
    expect(result.rejected).toBe("invalid-member-shape")
  })
})

describe("toggleTupletOnSelection — un-tuplet", () => {
  // Trailing rests (not real notes) after the tupled group, so un-tupleting — which
  // needs to reclaim ticks the compression had freed — has room to consume from.
  function buildUntupleFixture() {
    const notes = [makeNote(1), makeNote(2), makeRest("quarter"), makeRest("quarter")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const applied = toggleTupletOnSelection(score, [notes[0].id, notes[1].id], "s", 3)
    expect(applied.rejected).toBeUndefined()
    return applied.score
  }

  it("re-applying the same ratio over the whole group un-tuplets it, deleting the trailing auto-rest (not expanding it)", () => {
    const appliedScore = buildUntupleFixture()
    const tripletIds = appliedScore.parts[0].measures[0].notes.slice(0, 3).map((n) => n.id)

    const reverted = toggleTupletOnSelection(appliedScore, tripletIds, "s", 3)
    expect(reverted.rejected).toBeUndefined()
    const finalNotes = reverted.score.parts[0].measures[0].notes
    // 2 real notes kept + un-tupled, the 3rd (auto-generated rest) member is gone —
    // 4 entries total, not 5.
    expect(finalNotes).toHaveLength(4)
    expect(finalNotes.every((n) => n.tuplet === null)).toBe(true)
    expect(finalNotes[0].degree).toBe(1)
    expect(finalNotes[1].degree).toBe(2)
    expect(totalTicks(finalNotes)).toBe(480)
  })

  it("un-tupleting also works from a single member (cursor-on-member) selection", () => {
    const appliedScore = buildUntupleFixture()
    const middleMemberId = appliedScore.parts[0].measures[0].notes[1].id

    const reverted = toggleTupletOnSelection(appliedScore, [middleMemberId], "s", 3)
    expect(reverted.rejected).toBeUndefined()
    expect(reverted.score.parts[0].measures[0].notes.every((n) => n.tuplet === null)).toBe(true)
  })

  it("septuplet on 1 beat (4/4): un-tupleting deletes members 5-7 (the auto-rests), keeping only the 4 original notes", () => {
    // 4 sixteenth notes = 1 beat (120 ticks), matching a septuplet's 1/16 member duration
    // exactly — the case the user described explicitly.
    const originals = [makeNote(1, "sixteenth"), makeNote(2, "sixteenth"), makeNote(3, "sixteenth"), makeNote(4, "sixteenth")]
    const notes = [...originals, makeRest("quarter"), makeRest("quarter"), makeRest("quarter")]
    const score = makeScore([makePartWithNotes("s", "S", notes)])

    const applied = toggleTupletOnSelection(score, originals.map((n) => n.id), "s", 7)
    expect(applied.rejected).toBeUndefined()
    const septupletMembers = applied.score.parts[0].measures[0].notes.slice(0, 7)
    expect(septupletMembers).toHaveLength(7)
    expect(septupletMembers.slice(0, 4).map((n) => n.type)).toEqual(["note", "note", "note", "note"])
    expect(septupletMembers.slice(4, 7).every((n) => n.type === "rest")).toBe(true)

    const reverted = toggleTupletOnSelection(applied.score, septupletMembers.map((n) => n.id), "s", 7)
    expect(reverted.rejected).toBeUndefined()
    const finalNotes = reverted.score.parts[0].measures[0].notes
    // Members 5-7 (the auto-generated rests) are deleted outright — only 4 notes remain
    // from the septuplet group, followed by the 3 untouched quarter rests (7 total, not 10).
    expect(finalNotes).toHaveLength(7)
    expect(finalNotes.slice(0, 4).every((n) => n.type === "note" && n.duration === "sixteenth" && n.tuplet === null)).toBe(true)
    expect(finalNotes.slice(0, 4).map((n) => n.degree)).toEqual([1, 2, 3, 4])
    expect(totalTicks(finalNotes)).toBe(480)
  })

  it("round-trips a single quarter note through triplet apply + un-tuplet with no ticks lost", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const applied = toggleTupletOnSelection(score, [notes[0].id], "s", 3)
    expect(applied.rejected).toBeUndefined()
    const tripletIds = applied.score.parts[0].measures[0].notes.slice(0, 3).map((n) => n.id)

    const reverted = toggleTupletOnSelection(applied.score, tripletIds, "s", 3)
    expect(reverted.rejected).toBeUndefined()
    const finalNotes = reverted.score.parts[0].measures[0].notes
    // Exactly the original single quarter note back — not an eighth note (which would
    // silently drop half a beat from the measure).
    expect(finalNotes[0]).toMatchObject({ type: "note", degree: 1, duration: "quarter", tuplet: null })
    expect(finalNotes[1]).toMatchObject({ degree: 2 })
    expect(totalTicks(finalNotes)).toBe(480)
  })

  it("un-tupleting a fully-real group (no padding to discard) doesn't gain an extra beat", () => {
    // A quintuplet spanning the whole 4/4 measure where the auto-generated rest member
    // was subsequently given a real pitch (simulating "insert a note into the padding
    // slot"), leaving all 5 members real notes.
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const applied = toggleTupletOnSelection(
      score,
      [notes[0].id, notes[1].id, notes[2].id, notes[3].id],
      "s",
      5,
    )
    expect(applied.rejected).toBeUndefined()
    const members = applied.score.parts[0].measures[0].notes.slice(0, 5)
    expect(members.every((n) => n.tuplet !== null)).toBe(true)

    // Give the auto-generated rest (5th member) a real pitch, preserving its tuplet/duration.
    const withFifthNote = { ...applied.score }
    withFifthNote.parts = withFifthNote.parts.map((p) => ({
      ...p,
      measures: p.measures.map((m, mi) =>
        mi !== 0 ? m : {
          ...m,
          notes: m.notes.map((n, ni) => (ni !== 4 ? n : { ...n, type: "note" as const, degree: 5 as const })),
        }
      ),
    }))

    const reverted = toggleTupletOnSelection(withFifthNote, members.map((n) => n.id), "s", 5)
    expect(reverted.rejected).toBeUndefined()
    const finalNotes = reverted.score.parts[0].measures[0].notes
    expect(finalNotes.every((n) => n.tuplet === null)).toBe(true)
    // Total across the whole measure must stay 480 (4 beats) — not 480 + extra from the
    // 5 members each becoming a full, uncompressed quarter note.
    expect(totalTicks(finalNotes)).toBe(480)
  })
})

describe("toggleTupletOnSelection — no tuplet-inside-tuplet nesting", () => {
  it("rejects a different ratio applied over an existing tuplet group", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const applied = toggleTupletOnSelection(score, [notes[0].id, notes[1].id], "s", 3)
    const tripletIds = applied.score.parts[0].measures[0].notes.slice(0, 3).map((n) => n.id)

    const result = toggleTupletOnSelection(applied.score, tripletIds, "s", 5)
    expect(result.rejected).toBe("tuplet-nesting")
  })

  it("rejects a contiguous selection that partially overlaps an existing tuplet group", () => {
    const notes = [makeNote(1), makeNote(2), makeNote(3), makeNote(4)]
    const score = makeScore([makePartWithNotes("s", "S", notes)])
    const applied = toggleTupletOnSelection(score, [notes[0].id, notes[1].id], "s", 3)
    const afterNotes = applied.score.parts[0].measures[0].notes
    // Contiguous: the triplet's last (rest) member + the untouched follow-on note "4".
    const result = toggleTupletOnSelection(applied.score, [afterNotes[2].id, afterNotes[3].id], "s", 3)
    expect(result.rejected).toBe("tuplet-nesting")
  })

  it("re-selecting a septuplet whose ratio.normal doesn't match TUPLET_RATIOS[7] (e.g. the deferred normal:6, 3-beat-span variant) still un-tuplets on Alt+7, instead of a permanent tuplet-nesting reject", () => {
    // Hand-built, since there's no keyboard path to CREATE a normal:6 septuplet (only
    // normal:4 is wired into TUPLET_RATIOS) — but existing/imported data can still have
    // one (this is exactly the shape the demo score's bar 14 septuplet used), and it
    // must still be removable by its own member-count digit.
    const ratio = { actual: 7, normal: 6 }
    const notes: Note[] = [1, 2, 3, 4, 5, 6, 7].map((degree, i) => ({
      ...makeNote(degree as Note["degree"], "eighth"),
      tuplet: { position: (i === 0 ? "start" : i === 6 ? "end" : "middle") as "start" | "middle" | "end", ratio },
    }))
    const score = makeScore([makePartWithNotes("s", "S", notes)])

    const result = toggleTupletOnSelection(score, [notes[0].id], "s", 7)
    expect(result.rejected).toBeUndefined()
    const finalNotes = result.score.parts[0].measures[0].notes
    expect(finalNotes.every((n) => n.tuplet === null)).toBe(true)
    expect(totalTicks(finalNotes)).toBeCloseTo(totalTicks(notes))
  })
})
