import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "../test-helpers"
import { setMeasureKeyChange, setMeasureTimeSignatureChange, createHairpin, updateAnnotation } from "./annotations"
import { computeLayout } from "@/src/renderer/layout"

describe("createHairpin", () => {
  it("creates a span annotation from the first note to the fourth", () => {
    const part = makePart("s", "S", 3)
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const n3 = part.measures[0].notes[3].id
    const result = createHairpin(score, "s", 0, n0, n3, "cresc")
    expect(result.id).not.toBeNull()
    const ann = result.score.annotations.find((a) => a.id === result.id)!
    expect(ann).toMatchObject({ type: "hairpin", value: "cresc", noteId: n0, endNoteId: n3, partId: "s" })
  })

  it("normalises reversed endpoints so the stored span reads start-before-end", () => {
    const part = makePart("s", "S", 3)
    const score = makeScore([part])
    const n0 = part.measures[0].notes[0].id
    const n3 = part.measures[0].notes[3].id
    const result = createHairpin(score, "s", 0, n3, n0, "cresc") // end passed first
    const ann = result.score.annotations.find((a) => a.id === result.id)!
    expect(ann.noteId).toBe(n0)
    expect(ann.endNoteId).toBe(n3)
  })

  it("refuses a span whose endpoints belong to different parts", () => {
    const partS = makePart("s", "S", 3)
    const partA = makePart("a", "A", 3)
    const score = makeScore([partS, partA])
    const result = createHairpin(score, "s", 0, partS.measures[0].notes[0].id, partA.measures[0].notes[0].id, "cresc")
    expect(result.id).toBeNull()
    expect(result.score).toBe(score)
  })

  it("allows a single-note hairpin (startNoteId === endNoteId)", () => {
    const part = makePart("s", "S", 3)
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
    const part = makePart("s", "S", 3)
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
    const score = makeScore([makePart("s", "S", 3), makePart("a", "A", 3)])
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    expect(result.score.measureProperties[1].timeSignatureChange).toEqual({ numerator: 3, denominator: 4 })
    expect(result.score.measureProperties[0].timeSignatureChange).toBeNull()
    expect(result.score.measureProperties[2].timeSignatureChange).toBeNull()
    expect(result.score.parts).toBe(score.parts)
  })

  it("clears an existing timeSignatureChange", () => {
    let score = makeScore([makePart("s", "S", 3)])
    score = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 }).score
    const result = setMeasureTimeSignatureChange(score, 1, null)
    expect(result.score.measureProperties[1].timeSignatureChange).toBeNull()
  })

  it("never touches notes or annotations", () => {
    const score = makeScore([makePart("s", "S", 3)])
    const originalNotes = score.parts[0].measures[1].notes
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    expect(result.score.parts[0].measures[1].notes).toBe(originalNotes)
    expect(result.score.annotations).toBe(score.annotations)
  })

  it("content-mismatch after a time signature change flags the measure invalid but keeps it editable (M6 behavior)", () => {
    const score = makeScore([makePart("s", "S", 3)])
    // Measure 1 still holds 4 quarter-rests worth of 4/4 content after re-metering to 3/4.
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 })
    const plan = computeLayout(result.score, 794)
    expect(plan.invalidMeasures.has("s:1")).toBe(true)
    // Still editable: the measure and its notes are untouched, not removed or locked.
    expect(result.score.parts[0].measures[1].notes.length).toBeGreaterThan(0)
  })
})

describe("change label style", () => {
  it("stores the style fields it is given on a key change", () => {
    const score = makeScore([makePart("s", "S", 3)])
    const result = setMeasureKeyChange(score, 1, { key: "E", tonicMode: "do", italic: false, bold: true })
    expect(result.score.measureProperties[1].keyChange).toEqual({ key: "E", tonicMode: "do", italic: false, bold: true })
  })

  it("restyling an existing 3/4 change leaves every bar's notes untouched", () => {
    let score = makeScore([makePart("s", "S", 3)])
    score = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4 }).score
    const result = setMeasureTimeSignatureChange(score, 1, { numerator: 3, denominator: 4, italic: false, bold: false })
    expect(result.score.measureProperties[1].timeSignatureChange).toEqual({ numerator: 3, denominator: 4, italic: false, bold: false })
    expect(result.score.parts).toBe(score.parts)
  })
})
