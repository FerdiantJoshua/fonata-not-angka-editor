import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import { collapseMeasures } from "@/src/model/mutations"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model/constants"
import type { Score, Part, Annotation, Slur } from "@/src/model/types"
import { computeLayout, flattenRows, buildPartShownLookup } from "./layout"

// 3 parts × 6 measures, 2 measures per row → rows 0..2. All rests unless a test adds content.
function makeFixture(flags: { s?: boolean; a?: boolean; t?: boolean } = { a: true }, overrides: Partial<Score> = {}): Score {
  const parts = [makeTestPart("s", "S", 6), makeTestPart("a", "A", 6), makeTestPart("t", "T", 6)]
  parts[0] = { ...parts[0], hideWhenEmpty: !!flags.s }
  parts[1] = { ...parts[1], hideWhenEmpty: !!flags.a }
  parts[2] = { ...parts[2], hideWhenEmpty: !!flags.t }
  return makeTestScore(parts, { measuresPerRow: 2, ...overrides })
}

function withNote(score: Score, partId: string, measureIndex: number, patch: Partial<Part["measures"][number]["notes"][number]> = {}): Score {
  return {
    ...score,
    parts: score.parts.map((part) => {
      if (part.id !== partId) return part
      const measures = part.measures.map((measure, index) => {
        if (index !== measureIndex) return measure
        const [first, ...rest] = measure.notes
        return { notes: [{ ...first, type: "note" as const, degree: 1 as const, ...patch }, ...rest] }
      })
      return { ...part, measures }
    }),
  }
}

const rowsOf = (score: Score, viewMode: "page" | "pageless" = "page") => flattenRows(computeLayout(score, 794, undefined, viewMode))

describe("computeLayout — per-row part sets", () => {
  it("with no flags, every row holds every visible part and the plan matches the all-parts layout", () => {
    const plan = computeLayout(DEMO_SCORE, 794)
    for (const row of flattenRows(plan)) expect(row.partOrder).toEqual(plan.partOrder)
  })

  it("drops a flagged empty part from a row, and tightens the bands below it", () => {
    const score = withNote(makeFixture({ a: true }), "a", 2) // Alto has content in row 1 only
    const rows = rowsOf(score)
    expect(rows[0].partOrder).toEqual(["s", "t"])
    expect(rows[1].partOrder).toEqual(["s", "a", "t"])
    expect(rows[2].partOrder).toEqual(["s", "t"])
    expect(rows[0].partTops["a"]).toBeUndefined()
    expect(rows[0].partBaselines["t"]).toBeLessThan(rows[1].partBaselines["t"] - rows[1].y + rows[0].y)
  })

  it("keeps an unflagged empty part", () => {
    const rows = rowsOf(makeFixture({}))
    expect(rows.every((row) => row.partOrder.length === 3)).toBe(true)
  })

  it("a voice-2 note blocks hiding", () => {
    let score = makeFixture({ a: true })
    score = withNote(score, "a", 2, { voice: 2 })
    expect(rowsOf(score)[1].partOrder).toContain("a")
  })

  it("a rest followed by a dot is empty; a dot after a note is content", () => {
    const base = makeFixture({ a: true })
    const restDot = { ...base, parts: base.parts.map((p) => p.id !== "a" ? p : { ...p, measures: p.measures.map((m, i) => i !== 0 ? m : { notes: [m.notes[0], { ...m.notes[0], id: "dot1", type: "dot" as const }, ...m.notes.slice(1)] }) }) }
    expect(rowsOf(restDot)[0].partOrder).not.toContain("a")
    const noteDot = withNote(restDot, "a", 0)
    expect(rowsOf(noteDot)[0].partOrder).toContain("a")
  })

  it("an anchored dynamic over rests blocks hiding", () => {
    const base = makeFixture({ a: true })
    const annotation: Annotation = { id: "d", partId: "a", measureIndex: 2, noteId: null, endNoteId: null, type: "dynamic", value: "p", italic: true }
    expect(rowsOf({ ...base, annotations: [annotation] })[1].partOrder).toContain("a")
  })

  it("a hairpin passing through a row blocks hiding there", () => {
    const base = makeFixture({ a: true })
    const alto = base.parts[1]
    const hairpin: Annotation = { id: "h", partId: "a", measureIndex: 0, noteId: alto.measures[0].notes[0].id, endNoteId: alto.measures[5].notes[0].id, type: "hairpin", value: "cresc", italic: false }
    const rows = rowsOf({ ...base, annotations: [hairpin] })
    expect(rows.every((row) => row.partOrder.includes("a"))).toBe(true)
  })

  it("a slur passing through a row blocks hiding there", () => {
    const base = makeFixture({ a: true })
    const alto = base.parts[1]
    const slur: Slur = { id: "sl", partId: "a", startNoteId: alto.measures[0].notes[0].id, endNoteId: alto.measures[5].notes[0].id, direction: "above" }
    expect(rowsOf({ ...base, slurs: [slur] }).every((row) => row.partOrder.includes("a"))).toBe(true)
  })

  it("a collapsed multi-rest row counts as empty; zero-part rows fall back to the first visible part", () => {
    let score = makeFixture({ s: true, a: true, t: true })
    score = withNote(score, "t", 0) // row 0 keeps Tenor
    score = collapseMeasures(score, 2, 2).score
    const rows = rowsOf(score)
    expect(rows[0].partOrder).toEqual(["t"])        // fallback not applied: Tenor remains
    expect(rows[1].partOrder).toEqual(["s"])        // everything empty → first visible part
  })

  it("showAllPartsOnFirstSystem keeps row 0 complete only", () => {
    const score = makeFixture({ a: true }, { displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showAllPartsOnFirstSystem: true } })
    const rows = rowsOf(score)
    expect(rows[0].partOrder).toEqual(["s", "a", "t"])
    expect(rows[1].partOrder).toEqual(["s", "t"])
  })

  it("hiding is vertical only: rows hold the same measures and widths with flags on or off", () => {
    const flagged = rowsOf(makeFixture({ a: true }))
    const unflagged = rowsOf(makeFixture({}))
    expect(flagged.map((row) => row.measures.map((m) => [m.measureIndex, m.x, m.width]))).toEqual(
      unflagged.map((row) => row.measures.map((m) => [m.measureIndex, m.x, m.width])),
    )
  })

  it("anchors follow the row's first shown part when Soprano is hidden", () => {
    const base = makeFixture({ s: true })
    const row0Open = rowsOf(withNote(base, "s", 0))[0]
    const hidden = rowsOf(base)[0]
    expect(hidden.partOrder[0]).toBe("a")
    expect(hidden.barlineTop).toBeLessThan(hidden.partBaselines["a"])
    expect(hidden.barlineTop).toBeGreaterThanOrEqual(hidden.y)
    // Same top anchor offset as when Soprano is the first part
    expect(hidden.barlineTop - hidden.y).toBeCloseTo(row0Open.barlineTop - row0Open.y)
  })
})

describe("buildPartShownLookup", () => {
  it("reports shown/hidden per measure, covering measures inside a collapsed block", () => {
    let score = makeFixture({ a: true })
    score = withNote(score, "a", 0)
    score = collapseMeasures(score, 4, 2).score
    const lookup = buildPartShownLookup(computeLayout(score, 794))
    expect(lookup("a", 0)).toBe(true)
    expect(lookup("a", 2)).toBe(false)
    expect(lookup("a", 4)).toBe(false)
    expect(lookup("a", 5)).toBe(false)
    expect(lookup("s", 5)).toBe(true)
  })
})
