import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import type { Score } from "@/src/model/types"
import { computeLayout } from "./layout"
import { renderSlurs } from "./slur-renderer"

type PathProps = { d: string; stroke: string }

// 4 measures, 2 per row. Slur runs from measure 0's second note to measure 2's first note, so it
// crosses the row break between measure 1 and measure 2.
function makeSplitScore(direction: "above" | "below", tallNote = false): Score {
  const part = makeTestPart("s", "S", 4)
  const withDegree = (measureIndex: number, noteIndex: number, octave: number) => {
    const notes = part.measures[measureIndex].notes
    notes[noteIndex] = { ...notes[noteIndex], type: "note", degree: 1, octave }
  }
  withDegree(0, 1, 0)
  withDegree(2, 0, 0)
  if (tallNote) withDegree(1, 0, 2)
  return makeTestScore([part], {
    measuresPerRow: 2,
    slurs: [{ id: "sl", partId: "s", startNoteId: part.measures[0].notes[1].id, endNoteId: part.measures[2].notes[0].id, direction }],
  })
}

function visiblePath(score: Score, suffix: "start" | "end") {
  const plan = computeLayout(score, 794)
  const paths = (renderSlurs(plan, score).flat() as ReactElement<PathProps>[]).filter((element) => element.key === `slur-sl-${suffix}`)
  return paths[0].props.d
}

// "M x y Q cx cy x2 y2" → numbers
function parse(d: string): number[] {
  return d.match(/-?\d+(\.\d+)?/g)!.map(Number)
}

describe("row-crossing slur (Pass 8)", () => {
  it("draws exactly one visible piece per row, tagged start and end", () => {
    const score = makeSplitScore("above")
    const plan = computeLayout(score, 794)
    const visible = (renderSlurs(plan, score).flat() as ReactElement<PathProps>[]).filter((element) => element.props.stroke !== "transparent")
    expect(visible.map((element) => element.key)).toEqual(["slur-sl-start", "slur-sl-end"])
  })

  it.each(["above", "below"] as const)("the open end is flat at the dome's apex (%s)", (direction) => {
    const score = makeSplitScore(direction)
    const [noteX, baselineY, , controlY, openX, openY] = parse(visiblePath(score, "start"))
    expect(controlY).toBeCloseTo(openY)               // horizontal end tangent
    expect(openX).toBeGreaterThan(noteX)
    if (direction === "above") expect(openY).toBeLessThan(baselineY)
    else expect(openY).toBeGreaterThan(baselineY)

    // End piece is the mirror: starts open and flat, lands on the note.
    const [endOpenX, endOpenY, , endControlY, endNoteX, endBaselineY] = parse(visiblePath(score, "end"))
    expect(endControlY).toBeCloseTo(endOpenY)
    expect(endOpenX).toBeLessThan(endNoteX)
    if (direction === "above") expect(endOpenY).toBeLessThan(endBaselineY)
    else expect(endOpenY).toBeGreaterThan(endBaselineY)
  })

  it("an end note that is first in its row still gets a piece at least the minimum width", () => {
    const score = makeSplitScore("above")
    const [openX, , , , noteX] = parse(visiblePath(score, "end"))
    expect(noteX - openX).toBeGreaterThanOrEqual(24)
  })

  it("a taller note under the start piece raises its baseline", () => {
    const flat = parse(visiblePath(makeSplitScore("above"), "start"))[1]
    const tall = parse(visiblePath(makeSplitScore("above", true), "start"))[1]
    expect(tall).toBeLessThan(flat)
  })
})
