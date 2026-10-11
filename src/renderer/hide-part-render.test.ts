import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import type { Score } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"
import { renderPartLabels } from "./header-renderer"
import { renderBarlines } from "./barline-renderer"
import { renderCursor } from "./cursor-renderer"
import { hitTest, resolveAnnotationDropTarget } from "./hit-testing"

// 3 parts × 4 measures, 2 per row. Alto and Bass are flagged; only Alto has a note in row 1
// (measure 2) and Soprano is the only part with content in row 0.
function makeFixture(): Score {
  const parts = ["s", "a", "t"].map((id) => ({ ...makeTestPart(id, id.toUpperCase(), 4), hideWhenEmpty: id !== "s" }))
  const withNote = (partId: string, measureIndex: number) => {
    const part = parts.find((p) => p.id === partId)!
    const [first, ...rest] = part.measures[measureIndex].notes
    part.measures[measureIndex] = { notes: [{ ...first, type: "note", degree: 1 }, ...rest] }
  }
  withNote("s", 0)
  withNote("a", 2)
  return makeTestScore(parts, { measuresPerRow: 2 })
}

const flat = (grouped: ReactElement[][]) => grouped.flat()
const keysOf = (elements: ReactElement[]) => elements.map((element) => String(element.key))

describe("render passes read the row's part set", () => {
  const score = makeFixture()
  const plan = computeLayout(score, 794)
  const [row0, row1] = flattenRows(plan)

  it("row sets are as expected", () => {
    expect(row0.partOrder).toEqual(["s"])
    expect(row1.partOrder).toEqual(["s", "a"])
  })

  it("no note layouts exist for a part in a row where it is hidden (so notes and lyrics are never drawn)", () => {
    const partsInRow0 = new Set(row0.measures.flatMap((m) => Object.values(m.noteLayouts).map((nl) => nl.partId)))
    expect([...partsInRow0]).toEqual(["s"])
  })

  it("part labels: a part hidden in a row has no label there", () => {
    const keys = keysOf(flat(renderPartLabels(plan, score)))
    expect(keys).toContain("plbl-r0-s")
    expect(keys).not.toContain("plbl-r0-a")
    expect(keys).toContain("plbl-r1-a")
    expect(keys).not.toContain("plbl-r1-t")
  })

  it("barlines span only the row's shown parts", () => {
    const lines = flat(renderBarlines(plan, score)).filter((element) => element.type === "line")
    const row1Lines = lines.filter((element) => {
      const props = element.props as { y1: number }
      return props.y1 >= row1.y
    })
    expect(row1Lines.length).toBeGreaterThan(0)
    for (const element of row1Lines) {
      const props = element.props as { y2: number }
      expect(props.y2).toBeCloseTo(row1.rowContentBottom)
    }
    // Tenor has no band in either row, so rows end above where a Tenor band would sit.
    expect(row1.partTops["t"]).toBeUndefined()
  })

  it("no cursor, active-part bar or highlight is drawn for a part hidden in its row; position untouched", () => {
    const position = { partId: "a", measureIndex: 0, noteIndex: 0 }
    const elements = flat(renderCursor(plan, score, { mode: "input", cursorPosition: position, selection: null, activePart: "a" }))
    expect(keysOf(elements)).not.toContain("cursor")
    expect(keysOf(elements).some((key) => key === "active-part-r0")).toBe(false)
    expect(keysOf(elements)).toContain("active-part-r1")
    expect(position).toEqual({ partId: "a", measureIndex: 0, noteIndex: 0 })
  })

  it("selection highlight skips the row where the part is hidden", () => {
    const alto = score.parts[1]
    const hiddenNoteId = alto.measures[0].notes[1].id
    const shownNoteId = alto.measures[2].notes[1].id
    const cursorNote = alto.measures[2].notes[0]
    const elements = flat(renderCursor(plan, score, {
      mode: "select",
      cursorPosition: { partId: "a", measureIndex: 2, noteIndex: 0 },
      selection: [hiddenNoteId, shownNoteId, cursorNote.id],
      activePart: "a",
    }))
    const keys = keysOf(elements)
    expect(keys).toContain(`sel-${shownNoteId}`)
    expect(keys).not.toContain(`sel-${hiddenNoteId}`)
  })
})

describe("hit testing follows the row's shown parts", () => {
  const score = makeFixture()
  const plan = computeLayout(score, 794)
  const [row0, row1] = flattenRows(plan)

  it("a click below the last shown band in a row never resolves to a hidden part", () => {
    const x = row0.measures[0].x + 5
    const y = row0.rowContentBottom - 1
    const region = hitTest(x, y, plan, score)
    expect(region.kind).toBe("note")
    if (region.kind === "note") expect(region.partId).toBe("s")
  })

  it("system band resolves against the row's first shown part", () => {
    const toRests = (measure: Score["parts"][number]["measures"][number]) => ({ notes: measure.notes.map((n) => ({ ...n, type: "rest" as const, degree: null })) })
    const hiddenSopranoScore: Score = {
      ...score,
      parts: score.parts.map((p) => {
        if (p.id === "s") return { ...p, hideWhenEmpty: true, measures: p.measures.map((m, i) => (i < 2 ? toRests(m) : m)) }
        if (p.id === "t") {
          const [first, ...rest] = p.measures[0].notes
          return { ...p, hideWhenEmpty: true, measures: p.measures.map((m, i) => (i === 0 ? { notes: [{ ...first, type: "note" as const, degree: 1 as const }, ...rest] } : m)) }
        }
        return p
      }),
    }
    const hiddenPlan = computeLayout(hiddenSopranoScore, 794)
    const row = flattenRows(hiddenPlan)[0]
    expect(row.partOrder).toEqual(["t"])
    const firstShown = row.partOrder[0]
    const y = row.partContentTops[firstShown] - 1
    const target = resolveAnnotationDropTarget(row.measures[0].x + 5, y, hiddenPlan, hiddenSopranoScore)
    expect(target).toEqual(expect.objectContaining({ partId: null, measureIndex: 0 }))
    expect(target?.noteId).not.toBeNull()
  })

  it("unflagged scores resolve the same bands as before", () => {
    const plain = makeTestScore([makeTestPart("s", "S", 2), makeTestPart("a", "A", 2)])
    const plainPlan = computeLayout(plain, 794)
    const row = plainPlan.pages[0].rows[0]
    const noteLayout = Object.values(row.measures[0].noteLayouts).find((nl) => nl.partId === "a")!
    const region = hitTest(noteLayout.x, noteLayout.y - 2, plainPlan, plain)
    expect(region).toEqual(expect.objectContaining({ kind: "note", partId: "a" }))
  })

  void row1
})
