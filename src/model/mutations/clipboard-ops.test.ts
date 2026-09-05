import { describe, it, expect } from "vitest"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { buildClipboardPayload, pasteAtCursor } from "./clipboard-ops"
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
      { index: 0, notes: [makeNote("n0", 1), makeNote("n1", 2), makeNote("n2", 3), makeNote("n3", 4)], barlineEnd: "normal", timeSignatureChange: null, keyChange: null, collapsed: false, collapseGroupSize: null },
      { index: 1, notes: [makeNote("n4", 5), makeNote("n5", 6), makeNote("n6", 7), makeNote("n7", 1)], barlineEnd: "final", timeSignatureChange: null, keyChange: null, collapsed: false, collapseGroupSize: null },
    ],
    lyricLines: [],
    hideEmptyVerses: false,
  }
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
    parts: [part],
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
