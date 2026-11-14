import { describe, it, expect } from "vitest"
import { formBeatGroups } from "./overline-renderer"
import type { OverlineNoteInfo } from "./note-renderer"

const DIVISION = 120
const FOUR_FOUR = { numerator: 4, denominator: 4 }
const SIX_EIGHT = { numerator: 6, denominator: 8 }

function eighths(count: number): OverlineNoteInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    noteId: `n${i}`,
    overlineCount: 1,
    x: i * 10,
    slotX: i * 10,
    slotWidth: 10,
    topY: 0,
    tickOffset: i * (DIVISION / 2),
    tuplet: null,
    voice: 1,
  }))
}

const ids = (groups: OverlineNoteInfo[][]) => groups.map((g) => g.map((n) => n.noteId))

describe("formBeatGroups — pickup beat offset", () => {
  it("leaves a bar without a pickup unchanged", () => {
    expect(ids(formBeatGroups(eighths(4), DIVISION, FOUR_FOUR))).toEqual([["n0", "n1"], ["n2", "n3"]])
    expect(ids(formBeatGroups(eighths(4), DIVISION, FOUR_FOUR, 0))).toEqual([["n0", "n1"], ["n2", "n3"]])
  })

  it("a 2-beat 4/4 pickup of four eighths forms two groups", () => {
    expect(ids(formBeatGroups(eighths(4), DIVISION, FOUR_FOUR, 2 * DIVISION))).toEqual([["n0", "n1"], ["n2", "n3"]])
  })

  it("a 1.5-beat pickup groups from the bar's end, not its start", () => {
    // Pickup covers beats 2.5–4: n0 alone, n1+n2 share beat 4.
    expect(ids(formBeatGroups(eighths(3), DIVISION, FOUR_FOUR, 2.5 * DIVISION))).toEqual([["n0"], ["n1", "n2"]])
  })

  it("a 1-eighth pickup in 6/8 is its own group and keeps its overline", () => {
    expect(ids(formBeatGroups(eighths(1), DIVISION, SIX_EIGHT, 2.5 * DIVISION))).toEqual([["n0"]])
  })

  it("a lone eighth with no beam partner still forms a group", () => {
    expect(ids(formBeatGroups(eighths(1), DIVISION, FOUR_FOUR))).toEqual([["n0"]])
  })
})
