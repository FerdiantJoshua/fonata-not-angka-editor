import { describe, it, expect } from "vitest"
import { buildTieTargets } from "./ties"
import { makeTestPart, makeTestScore } from "../test-helpers"
import type { Note } from "../types"

const note = (id: string, tied = false): Note => ({
  id, type: "note", degree: 5, octave: 0, accidental: null, duration: "quarter", voice: 1, tuplet: null, tied, articulations: [],
})
const dot = (id: string): Note => ({ ...note(id), type: "dot", degree: null })
const rest = (id: string): Note => ({ ...note(id), type: "rest", degree: null })

function scoreWith(...measures: Note[][]) {
  const part = makeTestPart("p", "P", measures.length)
  part.measures = measures.map((notes) => ({ notes }))
  return makeTestScore([part])
}

describe("buildTieTargets", () => {
  it("ties to the next note", () => {
    expect(buildTieTargets(scoreWith([note("a", true), note("b"), rest("r1"), rest("r2")])).get("a")).toBe("b")
  })

  it("skips the tied note's own dots, across the barline", () => {
    const score = scoreWith([rest("r"), note("a", true), dot("d1"), dot("d2")], [note("b"), rest("r2"), rest("r3"), rest("r4")])
    expect(buildTieTargets(score).get("a")).toBe("b")
  })

  it("has no target when a rest comes first", () => {
    expect(buildTieTargets(scoreWith([note("a", true), dot("d"), rest("r"), note("b")])).has("a")).toBe(false)
  })

  it("has no target at the end of the part", () => {
    expect(buildTieTargets(scoreWith([rest("r1"), rest("r2"), note("a", true), dot("d")])).has("a")).toBe(false)
  })
})
