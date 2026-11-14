import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "../test-helpers"
import { addPart, reorderParts, toggleHideWhenEmpty } from "./parts"

describe("reorderParts", () => {
  it("moves a part to a new index", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A"), makePart("t", "T"), makePart("b", "B")])
    const result = reorderParts(score, "t", 1)
    expect(result.score.parts.map((p) => p.id)).toEqual(["s", "t", "a", "b"])
  })

  it("keeps part IDs stable (no new IDs, no re-creation)", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = reorderParts(score, "a", 0)
    expect(result.score.parts[0]).toBe(score.parts[1])
    expect(result.score.parts[1]).toBe(score.parts[0])
  })

  it("no-ops when the part is already at the target index", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = reorderParts(score, "s", 0)
    expect(result.score).toBe(score)
  })

  it("no-ops for an unknown part id", () => {
    const score = makeScore([makePart("s", "S")])
    const result = reorderParts(score, "missing", 0)
    expect(result.score).toBe(score)
  })
})

describe("addPart", () => {
  it("copies no measure attributes — measureProperties is referentially unchanged", () => {
    const score = makeScore([makePart("s", "S", 4)])
    score.measureProperties[1] = { ...score.measureProperties[1], keyChange: { key: "Db", tonicMode: "do" } }
    score.measureProperties[2] = { ...score.measureProperties[2], collapsed: true, collapseGroupSize: 1 }
    const before = score.measureProperties
    const result = addPart(score)
    expect(result.score.measureProperties).toBe(before)
    expect(result.score.measureProperties.length).toBe(result.score.parts[result.score.parts.length - 1].measures.length)
  })

  it("gives the new part fresh rest-filled measures matching the existing measure count", () => {
    const score = makeScore([makePart("s", "S", 3)])
    const result = addPart(score)
    const newPart = result.score.parts[result.score.parts.length - 1]
    expect(newPart.measures).toHaveLength(3)
    for (const measure of newPart.measures) {
      expect(measure.notes.every((n) => n.type === "rest")).toBe(true)
    }
  })
})

describe("toggleHideWhenEmpty", () => {
  it("flips only the target part and returns a new score", () => {
    const score = makeScore([makePart("s", "S"), makePart("a", "A")])
    const result = toggleHideWhenEmpty(score, "a")
    expect(result.score).not.toBe(score)
    expect(result.score.parts[0]).toBe(score.parts[0])
    expect(result.score.parts[1].hideWhenEmpty).toBe(true)
    expect(toggleHideWhenEmpty(result.score, "a").score.parts[1].hideWhenEmpty).toBe(false)
  })

  it("no-ops for an unknown part id", () => {
    const score = makeScore([makePart("s", "S")])
    expect(toggleHideWhenEmpty(score, "missing").score).toBe(score)
  })

  it("addPart defaults the flag to false", () => {
    const result = addPart(makeScore([makePart("s", "S", 4)]))
    expect(result.score.parts[result.score.parts.length - 1].hideWhenEmpty).toBe(false)
  })
})

describe("addPart in a pickup score", () => {
  it("creates partial bars where partialLength is set", () => {
    const base = makeScore([makePart("s", "S", 3)])
    const half = { numerator: 2, denominator: 4 }
    const score = {
      ...base,
      measureProperties: base.measureProperties.map((mp, i) => (i === 0 || i === 2 ? { ...mp, partialLength: half } : mp)),
    }
    const { score: next, newPartId } = addPart(score)
    const added = next.parts.find((p) => p.id === newPartId)!
    expect(added.measures[0].notes).toHaveLength(2)
    expect(added.measures[1].notes).toHaveLength(4)
    expect(added.measures[2].notes).toHaveLength(2)
    expect(added.measures[0].notes.every((n) => n.type === "rest" && n.duration === "quarter")).toBe(true)
  })
})
