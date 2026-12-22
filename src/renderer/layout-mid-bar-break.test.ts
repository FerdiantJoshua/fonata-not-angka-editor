import { describe, it, expect } from "vitest"
import { createHash } from "node:crypto"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { makeRest } from "@/src/model/accessors"
import { addMidBarBreak } from "@/src/model/mutations"
import type { Annotation, Duration, Note, Score } from "@/src/model/types"
import { computeLayout, flattenRows, assertTickAlignment, buildPartShownLookup, type LayoutPlan } from "./layout"

const planHash = (plan: LayoutPlan) => createHash("sha256")
  .update(JSON.stringify({ ...plan, invalidMeasures: [...plan.invalidMeasures] }))
  .digest("hex").slice(0, 16)

// A score without mid-bar breaks must lay out as it did before they existed.
// A deliberate layout change elsewhere updates these with `vitest -u`.
const demoWithoutBreaks = { ...DEMO_SCORE, midBarBreaks: [] }
describe("baseline: DEMO_SCORE with its mid-bar breaks taken out", () => {
  it("page view", () => {
    expect(planHash(computeLayout(demoWithoutBreaks, 794))).toMatchInlineSnapshot(`"3b68b270ddec0b24"`)
  })
  it("pageless view", () => {
    expect(planHash(computeLayout(demoWithoutBreaks, 794, undefined, "pageless"))).toMatchInlineSnapshot(`"02f46aad48ee0350"`)
  })
})

// DEMO_SCORE carries one break of each kind: a line break in bar 33, a page break in bar 36.
describe("DEMO_SCORE's mid-bar breaks", () => {
  it("both take effect", () => {
    const rows = flattenRows(computeLayout(DEMO_SCORE, 794))
    const tailRow = (measureIndex: number) => rows.findIndex((row) => row.measures[0].measureIndex === measureIndex && row.measures[0].piece?.role === "tail")
    expect(tailRow(32)).toBeGreaterThan(0)
    expect(rows[tailRow(32)].pageIndex).toBe(rows[tailRow(32) - 1].pageIndex)
    expect(tailRow(35)).toBeGreaterThan(0)
    expect(rows[tailRow(35)].pageIndex).toBe(rows[tailRow(35) - 1].pageIndex + 1)
  })
})

const note = (degree: number, duration: Duration = "quarter", octave = 0): Note => ({ ...makeRest(duration), type: "note", degree: degree as Note["degree"], octave })
const bar = () => ({ notes: [note(5), note(5), note(3), note(1, "eighth"), note(2, "eighth")] })

function baseScore(overrides: Partial<Score> = {}): Score {
  const part = makePart("s", "S", 4)
  part.measures = [bar(), bar(), bar(), bar()]
  return makeScore([part], overrides)
}
const withBreak = (score: Score, measureIndex = 1, offset = 6, kind: "line" | "page" = "line") =>
  addMidBarBreak(score, measureIndex, offset, kind).score
const layout = (score: Score, view: "page" | "pageless" = "page") => computeLayout(score, 794, undefined, view)
const rowsOf = (plan: LayoutPlan) => flattenRows(plan).map((row) =>
  row.measures.map((m) => `${m.measureIndex}${m.piece ? m.piece.role[0] : ""}`).join(" "))

describe("mid-bar break: rows and pages", () => {
  it("ends the row at the head and starts the next at the tail", () => {
    const score = withBreak(baseScore())
    const plan = layout(score)
    expect(rowsOf(plan)).toEqual(["0 1h", "1t 2 3"])
    const [head, tail] = [flattenRows(plan)[0].measures[1], flattenRows(plan)[1].measures[0]]
    const ids = score.parts[0].measures[1].notes.map((n) => n.id)
    expect(Object.keys(head.noteLayouts)).toEqual(ids.slice(0, 3))
    expect(Object.keys(tail.noteLayouts)).toEqual(ids.slice(3))
    expect(tail.tickSlots[0].x).toBe(head.tickSlots[0].x)
    expect(() => assertTickAlignment(plan)).not.toThrow()
  })
  it("does not count a leading tail toward the bars-per-row limit, but counts a head", () => {
    const part = makePart("s", "S", 6)
    const score = withBreak(makeScore([part], { measuresPerRow: 2 }), 1, 6)
    expect(rowsOf(layout(score))).toEqual(["0 1h", "1t 2 3", "4 5"])
  })
  it("starts a new page for a page break, and only a new row in pageless view", () => {
    const score = withBreak(baseScore(), 1, 6, "page")
    expect(flattenRows(layout(score)).map((row) => row.pageIndex)).toEqual([0, 1])
    expect(rowsOf(layout(score, "pageless"))).toEqual(["0 1h", "1t 2 3"])
  })
  it("ignores a break that is no longer allowed", () => {
    const score = withBreak(baseScore())
    score.parts[0].measures[1] = { notes: [note(1), note(2), note(3, "whole" as Duration)] }
    expect(rowsOf(layout(score))).toEqual(["0 1 2 3"])
  })
})

describe("mid-bar break: each row reserves space for its own piece", () => {
  it("reserves lyric lines only for the verses in that piece", () => {
    const score = withBreak(baseScore())
    const ids = score.parts[0].measures[1].notes.map((n) => n.id)
    const verse = (verseNumber: number, noteId: string) => ({ verseNumber, syllables: { [noteId]: { text: "la", connector: "none" as const } } })
    score.parts[0].hideEmptyVerses = true
    score.parts[0].lyricLines = [verse(1, ids[0]), verse(2, ids[4])]
    const [first, second] = flattenRows(layout(score))
    expect(Object.keys(first.partLyricTops.s)).toEqual(["0"])
    expect(Object.keys(second.partLyricTops.s)).toEqual(["1"])
  })
  it("gives a high note's height only to the row that holds it", () => {
    const score = withBreak(baseScore())
    score.parts[0].measures[1].notes[4].octave = 4
    const [first, second] = flattenRows(layout(score))
    expect(second.height).toBeGreaterThan(first.height)
  })
  it("reserves room under a below slur only in the row that holds it", () => {
    const score = withBreak(baseScore())
    const ids = score.parts[0].measures[1].notes.map((n) => n.id)
    score.slurs = [{ id: "x", partId: "s", startNoteId: ids[0], endNoteId: ids[1], direction: "below" }]
    const [first, second] = flattenRows(layout(score))
    expect(first.height).toBeGreaterThan(second.height)
  })
  it("hides an empty part per piece, and navigation still reaches it", () => {
    const rest = makePart("b", "B", 4)
    rest.hideWhenEmpty = true
    rest.measures[1] = { notes: [makeRest("quarter"), makeRest("quarter"), makeRest("quarter"), note(1)] }
    const score = withBreak({ ...baseScore(), parts: [baseScore().parts[0], rest] })
    const plan = layout(score)
    expect(flattenRows(plan).map((row) => row.partOrder)).toEqual([["s"], ["s", "b"]])
    expect(buildPartShownLookup(plan)("b", 1)).toBe(true)
  })
  it("puts an annotation's band on the piece that holds its note", () => {
    const score = withBreak(baseScore())
    const noteId = score.parts[0].measures[1].notes[4].id
    const annotation: Annotation = { id: "a", partId: "s", measureIndex: 1, noteId, endNoteId: null, type: "dynamic", value: "f", italic: true }
    score.annotations = [annotation]
    const [first, second] = flattenRows(layout(score))
    expect(first.partAnnotationTops.s).toBeUndefined()
    expect(second.partAnnotationTops.s).toBeDefined()
  })
})
