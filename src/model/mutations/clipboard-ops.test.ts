import { describe, it, expect } from "vitest"
import { makeTestScore } from "../test-helpers"
import { buildClipboardPayload, pasteAtCursor, deleteSelection, deleteAtCursor, cutSelection } from "./clipboard-ops"
import type { Score, Part, Note, Annotation } from "../types"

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

function makeScore(): Score {
  const part: Part = {
    id: "p1",
    name: "S",
    color: "var(--primary)",
    visible: true,
    measures: [
      { notes: [makeNote("n0", 1), makeNote("n1", 2), makeNote("n2", 3), makeNote("n3", 4)] },
      { notes: [makeNote("n4", 5), makeNote("n5", 6), makeNote("n6", 7), makeNote("n7", 1)] },
    ],
    lyricLines: [],
    hideEmptyVerses: false, hideWhenEmpty: false,
  }
  return makeTestScore([part])
}

function annotationAt(patch: Partial<Annotation>): Annotation {
  return {
    id: `ann-${Math.random().toString(36).slice(2, 6)}`,
    partId: "p1",
    measureIndex: 0,
    noteId: null,
    endNoteId: null,
    type: "hairpin",
    value: "cresc",
    italic: false,
    ...patch,
  }
}

describe("clipboard span-annotation handling", () => {
  it("copies a fully-enclosed span and drops one that only partially overlaps the run", () => {
    const enclosed = annotationAt({ noteId: "n1", endNoteId: "n2" })
    const partial = annotationAt({ noteId: "n2", endNoteId: "n5" }) // n5 is outside the copied run
    const score: Score = { ...makeScore(), annotations: [enclosed, partial] }

    const payload = buildClipboardPayload(score, "p1", ["n0", "n1", "n2", "n3"])
    expect(payload.annotations).toHaveLength(1)
    expect(payload.annotations[0]).toMatchObject({ noteId: "n1", endNoteId: "n2" })

    const result = pasteAtCursor(score, { partId: "p1", measureIndex: 1, noteIndex: 0 }, payload)
    expect(result.rejected).toBeUndefined()
    // "n5" gets overwritten by paste — the partial-overlap hairpin must not survive under any id.
    const hairpins = result.score.annotations.filter((a) => a.type === "hairpin")
    const pastedHairpin = hairpins.find((a) => a.noteId !== "n1")
    expect(pastedHairpin).toBeDefined()
    expect(pastedHairpin!.noteId).not.toBeNull()
    expect(pastedHairpin!.endNoteId).not.toBeNull()
    expect(hairpins.every((a) => a.endNoteId !== "n5")).toBe(true)
  })

  it("preserves a copied slur's direction rather than resetting it to above", () => {
    const score: Score = {
      ...makeScore(),
      slurs: [{ id: "sl1", partId: "p1", startNoteId: "n0", endNoteId: "n1", direction: "below" }],
    }
    const payload = buildClipboardPayload(score, "p1", ["n0", "n1"])
    expect(payload.slurs).toEqual([{ startNoteId: "n0", endNoteId: "n1", direction: "below" }])

    const result = pasteAtCursor(score, { partId: "p1", measureIndex: 1, noteIndex: 0 }, payload)
    const pastedSlur = result.score.slurs.find((s) => s.id !== "sl1")
    expect(pastedSlur).toBeDefined()
    expect(pastedSlur!.direction).toBe("below")
  })
})

describe("deleteSelection / deleteAtCursor", () => {
  function scoreWithAttachments(): Score {
    const base = makeScore()
    return {
      ...base,
      slurs: [{ id: "sl1", partId: "p1", startNoteId: "n1", endNoteId: "n2", direction: "above" }],
      annotations: [annotationAt({ noteId: "n1" })],
      parts: base.parts.map((p) => ({
        ...p,
        lyricLines: [{ verseNumber: 1, syllables: { n1: { text: "la", connector: "none" as const }, n3: { text: "do", connector: "none" as const } } }],
      })),
    }
  }

  it("turns a two-measure range into rests with fresh ids and cursors the first", () => {
    const score = makeScore()
    const result = deleteSelection(score, "p1", ["n2", "n3", "n4", "n5"])
    const notes = result.score.parts[0].measures.flatMap((m) => m.notes)
    expect(notes.map((n) => n.type)).toEqual(["note", "note", "rest", "rest", "rest", "rest", "note", "note"])
    expect(notes.slice(2, 6).every((n) => !["n2", "n3", "n4", "n5"].includes(n.id))).toBe(true)
    expect(result.newCursor).toEqual({ partId: "p1", measureIndex: 0, noteIndex: 2 })
  })

  it("removes the deleted note's lyric, slur and anchored annotation, keeping others", () => {
    const result = deleteAtCursor(scoreWithAttachments(), { partId: "p1", measureIndex: 0, noteIndex: 1 })
    expect(result.score.slurs).toHaveLength(0)
    expect(result.score.annotations).toHaveLength(0)
    const syllables = result.score.parts[0].lyricLines[0].syllables
    expect(syllables["n1"]).toBeUndefined()
    expect(syllables["n3"]?.text).toBe("do")
    expect(result.newCursor).toEqual({ partId: "p1", measureIndex: 0, noteIndex: 1 })
    expect(result.score.parts[0].measures[0].notes[1].type).toBe("rest")
  })

  it("cut still leaves the cursor on the last converted note", () => {
    const result = cutSelection(makeScore(), "p1", ["n2", "n3", "n4"])
    expect(result.newCursor).toEqual({ partId: "p1", measureIndex: 1, noteIndex: 0 })
  })
})
