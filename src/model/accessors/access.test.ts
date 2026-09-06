import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "../test-helpers"
import { annotationsAtSlot, effectiveTimeSignatures, effectiveTonicMode } from "./access"
import { DEMO_SCORE } from "../demo-score"
import type { Annotation } from "../types"

function makeAnnotation(id: string, overrides: Partial<Annotation> = {}): Annotation {
  return {
    id,
    partId: "s",
    measureIndex: 0,
    noteId: null,
    endNoteId: null,
    type: "text",
    value: id,
    italic: false,
    ...overrides,
  }
}

describe("annotationsAtSlot", () => {
  it("returns matches at a slot in array (stack) order", () => {
    const score = makeScore([makePart("s", "S")], { annotations: [
      makeAnnotation("a1"),
      makeAnnotation("a2"),
      makeAnnotation("a3", { measureIndex: 1 }),
    ] })
    expect(annotationsAtSlot(score, "s", 0, null).map((a) => a.id)).toEqual(["a1", "a2"])
  })

  it("returns an empty array when nothing is anchored at the slot", () => {
    const score = makeScore([makePart("s", "S")], { annotations: [makeAnnotation("a1")] })
    expect(annotationsAtSlot(score, "s", 5, null)).toEqual([])
  })

  it("distinguishes system band (partId null) from part bands", () => {
    const score = makeScore([makePart("s", "S")], { annotations: [
      makeAnnotation("sys1", { partId: null }),
      makeAnnotation("part1", { partId: "s" }),
    ] })
    expect(annotationsAtSlot(score, null, 0, null).map((a) => a.id)).toEqual(["sys1"])
    expect(annotationsAtSlot(score, "s", 0, null).map((a) => a.id)).toEqual(["part1"])
  })
})

describe("effectiveTimeSignatures", () => {
  it("returns the score-level time signature before any mid-score change", () => {
    const result = effectiveTimeSignatures(DEMO_SCORE)
    expect(result[0]).toEqual(DEMO_SCORE.timeSignature)
  })

  it("switches to 3/4 at the demo score's M17 change and reverts to 4/4 at M18", () => {
    const result = effectiveTimeSignatures(DEMO_SCORE)
    const m17 = DEMO_SCORE.measureProperties.findIndex((mp) => mp.timeSignatureChange?.numerator === 3)
    expect(m17).toBeGreaterThanOrEqual(0)
    expect(result[m17]).toEqual({ numerator: 3, denominator: 4 })
    expect(result[m17 + 1]).toEqual({ numerator: 4, denominator: 4 })
  })

  it("returns one entry per measure of parts[0]", () => {
    const result = effectiveTimeSignatures(DEMO_SCORE)
    expect(result.length).toBe(DEMO_SCORE.parts[0].measures.length)
  })
})

describe("effectiveTonicMode", () => {
  it("falls back to Score.tonicMode before any key change", () => {
    const score = makeScore([makePart("s", "S", 3)])
    expect(effectiveTonicMode(score, 0)).toBe("do")
    expect(effectiveTonicMode(score, 2)).toBe("do")
  })

  it("picks up a key change's own tonic mode from its measure onward", () => {
    const part = makePart("s", "S", 4)
    const score = makeScore([part])
    score.measureProperties[2] = { ...score.measureProperties[2], keyChange: { key: "A", tonicMode: "la" } }
    expect(effectiveTonicMode(score, 1)).toBe("do")
    expect(effectiveTonicMode(score, 2)).toBe("la")
    expect(effectiveTonicMode(score, 3)).toBe("la")
  })

  it("uses the latest key change when multiple exist", () => {
    const part = makePart("s", "S", 4)
    const score = makeScore([part])
    score.measureProperties[1] = { ...score.measureProperties[1], keyChange: { key: "A", tonicMode: "la" } }
    score.measureProperties[3] = { ...score.measureProperties[3], keyChange: { key: "C", tonicMode: "do" } }
    expect(effectiveTonicMode(score, 2)).toBe("la")
    expect(effectiveTonicMode(score, 3)).toBe("do")
  })
})
