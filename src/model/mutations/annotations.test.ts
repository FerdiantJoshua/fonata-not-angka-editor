import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "../test-helpers"
import { setMeasureKeyChange, setMeasureTimeSignatureChange, createHairpin, updateAnnotation, createAnnotation, deleteAnnotation, reanchorAnnotation, addRehearsalMark, suggestRehearsalText } from "./annotations"
import { makeTestPart, makeTestScore } from "../test-helpers"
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

describe("rehearsal marks", () => {
  const scoreWithMarks = (marks: [number, string][]) => {
    let score = makeTestScore([makeTestPart("s", "S", 24)])
    for (const [measureIndex, value] of marks) {
      score = createAnnotation(score, { partId: null, measureIndex, noteId: null, type: "rehearsal", value }).score
    }
    return score
  }
  const marksOf = (score: ReturnType<typeof scoreWithMarks>) =>
    score.annotations.filter((a) => a.type === "rehearsal").map((a) => [a.measureIndex, a.value])

  it("stores a measure-anchored annotation for all parts", () => {
    const { score, id } = addRehearsalMark(scoreWithMarks([]), 8)
    expect(score.annotations).toEqual([
      { id, partId: null, measureIndex: 8, noteId: null, endNoteId: null, type: "rehearsal", value: "A", italic: false, bold: false },
    ])
  })

  it.each([
    ["the next letter", [[0, "A"], [8, "B"]], 16, "C"],
    ["Z -> AA", [[0, "Z"]], 8, "AA"],
    ["AZ -> BA", [[0, "AZ"]], 8, "BA"],
    ["number + 1", [[0, "12"]], 8, "13"],
    ["other text -> A", [[0, "A1"]], 8, "A"],
    ["no earlier mark -> A", [[10, "D"]], 4, "A"],
    ["a result longer than 4 characters -> A", [[0, "ZZZZ"]], 8, "A"],
    ["9999 -> A", [[0, "9999"]], 8, "A"],
    ["lowercase stays lowercase", [[0, "b"]], 8, "c"],
  ] as [string, [number, string][], number, string][])("suggests %s", (_label, marks, measureIndex, expected) => {
    expect(suggestRehearsalText(scoreWithMarks(marks), measureIndex)).toBe(expected)
  })

  it("inserting between marks follows the earlier one and renumbers nothing", () => {
    const { score } = addRehearsalMark(scoreWithMarks([[0, "A"], [16, "B"]]), 8)
    expect(marksOf(score).sort()).toEqual([[0, "A"], [16, "B"], [8, "B"]].sort())
  })

  it("a measure holds one mark: adding again returns the existing mark and the same score", () => {
    const first = addRehearsalMark(scoreWithMarks([]), 5)
    const second = addRehearsalMark(first.score, 5)
    expect(second.score).toBe(first.score)
    expect(second.id).toBe(first.id)
  })

  it("an empty or 5-character text is refused: the mark keeps its text", () => {
    const { score, id } = addRehearsalMark(scoreWithMarks([]), 0)
    expect(updateAnnotation(score, id, { value: "" }).score).toBe(score)
    expect(updateAnnotation(score, id, { value: "Intro" }).score).toBe(score)
    expect(updateAnnotation(score, id, { value: "Bri1" }).score.annotations[0].value).toBe("Bri1")
  })

  it("is never re-anchored by a drag", () => {
    const { score, id } = addRehearsalMark(scoreWithMarks([]), 0)
    expect(reanchorAnnotation(score, id, { partId: "s", measureIndex: 3, noteId: null }).score).toBe(score)
  })

  it("is deleted like any annotation", () => {
    const { score, id } = addRehearsalMark(scoreWithMarks([]), 0)
    expect(deleteAnnotation(score, id).score.annotations).toEqual([])
  })
})
