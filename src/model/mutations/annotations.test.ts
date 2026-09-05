import { describe, it, expect } from "vitest"
import { createMeasure } from "../accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
import { setMeasureTimeSignatureChange, createHairpin, updateAnnotation } from "./annotations"
import { computeLayout } from "@/src/renderer/layout"
import type { Score, Part } from "../types"

function makePart(id: string, name: string, measureCount = 3): Part {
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
    pageBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

describe("createHairpin", () => {
  it("creates a span annotation from the first note to the fourth", () => {
    const part = makePart("s", "S")
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const n3 = part.measures[0].notes[3].id
    const result = createHairpin(score, "s", 0, n0, n3, "cresc")
    expect(result.id).not.toBeNull()
    const ann = result.score.annotations.find((a) => a.id === result.id)!
    expect(ann).toMatchObject({ type: "hairpin", value: "cresc", noteId: n0, endNoteId: n3, partId: "s" })
  })

  it("normalises reversed endpoints so the stored span reads start-before-end", () => {
    const part = makePart("s", "S")
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const n3 = part.measures[0].notes[3].id
    const result = createHairpin(score, "s", 0, n3, n0, "cresc") // end passed first
    const ann = result.score.annotations.find((a) => a.id === result.id)!
    expect(ann.noteId).toBe(n0)
    expect(ann.endNoteId).toBe(n3)
  })

  it("refuses a span whose endpoints belong to different parts", () => {
    const partS = makePart("s", "S")
    const partA = makePart("a", "A")
    const score = makeScore([partS, partA])
    const result = createHairpin(score, "s", 0, partS.measures[0].notes[0].id, partA.measures[0].notes[0].id, "cresc")
    expect(result.id).toBeNull()
    expect(result.score).toBe(score)
  })

  it("allows a single-note hairpin (startNoteId === endNoteId)", () => {
    const part = makePart("s", "S")
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const result = createHairpin(score, "s", 0, n0, n0, "cresc")
    expect(result.id).not.toBeNull()
    const ann = result.score.annotations.find((a) => a.id === result.id)!
    expect(ann.noteId).toBe(n0)
    expect(ann.endNoteId).toBe(n0)
  })
})

describe("updateAnnotation — hairpin cresc/dim switch", () => {
  it("switching to decrescendo preserves id, noteId, endNoteId and partId", () => {
    const part = makePart("s", "S")
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const n3 = part.measures[0].notes[3].id
    const created = createHairpin(score, "s", 0, n0, n3, "cresc")
    const result = updateAnnotation(created.score, created.id!, { value: "dim" })
    const ann = result.score.annotations.find((a) => a.id === created.id)!
    expect(ann).toMatchObject({ id: created.id, noteId: n0, endNoteId: n3, partId: "s", value: "dim" })
  })
})

describe("setMeasureTimeSignatureChange", () => {
  it("writes timeSignatureChange across every part at the target measure", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    for (const part of result.score.parts) {
      expect(part.measures[1].timeSignatureChange).toEqual({ numerator: 3, denominator: 4 })
      expect(part.measures[0].timeSignatureChange).toBeNull()
      expect(part.measures[2].timeSignatureChange).toBeNull()
    }
  })

  it("clears an existing timeSignatureChange", () => {
    let score = makeScore([makePart("s", "S")])
    score = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 }).score
    const result = setMeasureTimeSignatureChange(score, 1, null)
    expect(result.score.parts[0].measures[1].timeSignatureChange).toBeNull()
  })

  it("never touches notes or annotations", () => {
    const score = makeScore([makePart("s", "S")])
    const originalNotes = score.parts[0].measures[1].notes
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    expect(result.score.parts[0].measures[1].notes).toBe(originalNotes)
    expect(result.score.annotations).toBe(score.annotations)
  })

  it("content-mismatch after a time signature change flags the measure invalid but keeps it editable (M6 behavior)", () => {
    const score = makeScore([makePart("s", "S")])
    // Measure 1 still holds 4 quarter-rests worth of 4/4 content after re-metering to 3/4.
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    const plan = computeLayout(result.score, 794)
    expect(plan.invalidMeasures.has("s:1")).toBe(true)
    // Still editable: the measure and its notes are untouched, not removed or locked.
    expect(result.score.parts[0].measures[1].notes.length).toBeGreaterThan(0)
  })
})
