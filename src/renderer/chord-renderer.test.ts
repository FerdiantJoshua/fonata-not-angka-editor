import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "@/src/model/accessors"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import type { ChordSymbol, Score } from "@/src/model"
import { computeLayout, flattenRows, chordTextX } from "./layout"
import { renderChords } from "./chord-renderer"
import { FLAT_SIGN } from "./chord-text"
import { parseDataHit } from "./hit-testing"

const QUARTER = CHORD_TICKS_PER_QUARTER
const SELECT = { mode: "select" as const, cursorPosition: null, chordTickOffset: null, chordDraft: "", chordSelectionAnchor: null }

interface TextProps { x: number; y: number; fontStyle: string; className?: string; "data-hit"?: string; children: ReactElement<{ children: string }>[] }
interface RectProps { x: number; y: number; width: number; height: number; className?: string }

const keyed = (elements: ReactElement[], prefix: string) => elements.filter((element) => String(element.key).startsWith(prefix))
const textOf = (element: ReactElement) => (element.props as TextProps).children.map((span) => span.props.children).join("")

function chord(id: string, measureIndex: number, tickOffset: number, text: string): ChordSymbol {
  return { id, measureIndex, tickOffset, text }
}

function fixture(chords: ChordSymbol[], overrides: Partial<Score> = {}) {
  const score = makeTestScore([makeTestPart("s", "S", 8)], { chords, ...overrides })
  const plan = computeLayout(score, 794)
  return { score, plan, rows: flattenRows(plan) }
}

describe("renderChords (Pass 12)", () => {
  it("draws each chord upright on the chord band, at its slot's numeral left edge, on page 0", () => {
    const { score, plan, rows } = fixture([chord("c1", 0, QUARTER, "Bbm7")])
    const pages = renderChords(plan, score, SELECT)
    const [text] = keyed(pages[0], "chord-c1")
    const props = text.props as TextProps
    const slot = rows[0].measures[0].tickSlots[1]
    expect(textOf(text)).toBe(`B${FLAT_SIGN}m7`)
    expect(props.fontStyle).toBe("normal")
    expect(props.y).toBe(rows[0].chordBandTop)
    expect(props.x).toBe(chordTextX(rows[0].measures[0].x + slot.x + slot.width / 2, DEFAULT_DISPLAY_SETTINGS.fontSize))
    expect(props.className).toBeUndefined()   // prints
  })

  it("a chord carries a data-hit that resolves to its slot", () => {
    const { score, plan } = fixture([chord("c1", 3, 2 * QUARTER, "G7")])
    const [text] = keyed(renderChords(plan, score, SELECT)[0], "chord-c1")
    expect(parseDataHit((text.props as TextProps)["data-hit"]!)).toEqual({ kind: "chord", measureIndex: 3, tickOffset: 2 * QUARTER })
  })

  it("draws nothing when showChords is off", () => {
    const { score, plan } = fixture([chord("c1", 0, 0, "C")], { displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showChords: false } })
    expect(renderChords(plan, score, SELECT).flat()).toHaveLength(0)
  })

  it("draws nothing extra outside chord mode", () => {
    const { score, plan } = fixture([chord("c1", 0, 0, "C")])
    const all = renderChords(plan, score, SELECT).flat()
    expect(all).toHaveLength(1)
  })
})

describe("renderChords — chord mode overlays", () => {
  const chordMode = (measureIndex: number, tickOffset: number, draft: string, anchor: { measureIndex: number; tickOffset: number } | null = null) => ({
    mode: "chord" as const,
    cursorPosition: { partId: "s", measureIndex, noteIndex: 0 },
    chordTickOffset: tickOffset,
    chordDraft: draft,
    chordSelectionAnchor: anchor,
  })

  it("the draft replaces the stored chord, with a cursor box and a caret, all screen-only", () => {
    const { score, plan } = fixture([chord("c1", 0, 0, "C")])
    const elements = renderChords(plan, score, chordMode(0, 0, "C7")).flat()
    expect(keyed(elements, "chord-c1")).toHaveLength(0)
    const [draft] = keyed(elements, "chord-draft")
    expect(textOf(draft)).toBe("C7")
    for (const key of ["chord-draft", "chord-cursor", "chord-caret"]) {
      expect((keyed(elements, key)[0].props as RectProps).className).toBe("screen-only")
    }
    const caret = keyed(elements, "chord-caret")[0].props as RectProps
    expect(caret.x).toBeGreaterThan((draft.props as TextProps).x)
  })

  it("an unchanged draft keeps the stored chord drawn (so it still prints)", () => {
    const { score, plan } = fixture([chord("c1", 0, 0, "C")])
    const elements = renderChords(plan, score, chordMode(0, 0, "C")).flat()
    expect(keyed(elements, "chord-c1")).toHaveLength(1)
    expect(keyed(elements, "chord-draft")).toHaveLength(0)
    expect(keyed(elements, "chord-cursor")).toHaveLength(1)
  })

  it("a draft in a row with no chords draws the overlay and leaves row geometry unchanged", () => {
    const { score, plan, rows } = fixture([])
    expect(rows[1].chordBandTop).toBeNull()
    const elements = renderChords(plan, score, chordMode(5, QUARTER, "Em")).flat()
    const [draft] = keyed(elements, "chord-draft")
    expect(textOf(draft)).toBe("Em")
    expect((draft.props as TextProps).y).toBe(rows[1].chordCursorBaseline)
    expect((draft.props as TextProps).y).toBeLessThan(rows[1].partBaselines["s"])
    // The plan the overlay was drawn on is the plan of the same score in select mode: no reflow.
    expect(computeLayout(score, 794)).toEqual(plan)
  })

  it("highlights every slot from the anchor to the cursor, across measures", () => {
    const { score, plan } = fixture([])
    const elements = renderChords(plan, score, chordMode(1, QUARTER, "", { measureIndex: 0, tickOffset: 2 * QUARTER })).flat()
    const highlights = keyed(elements, "chordsel-")
    expect(highlights).toHaveLength(4)   // m0 beats 3-4, m1 beats 1-2
    expect(highlights.every((element) => (element.props as RectProps).className === "screen-only")).toBe(true)
  })
})
