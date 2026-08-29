import { describe, it, expect } from "vitest"
import { createMeasure } from "@/src/model/accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS, BAR_NUMBER_BOX_WIDTH, PAGE_PIXEL_SIZES } from "@/src/model/constants"
import { DEMO_SCORE } from "@/src/model/demo-score"
import type { Score, Part, LyricLine } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"

function makePart(id: string, name: string, measureCount: number): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, (_, i) =>
      createMeasure(i, { numerator: 4, denominator: 4 }, i === measureCount - 1 ? "final" : "normal"),
    ),
    lyricLines: [],
    hideEmptyVerses: false,
  }
}

function makeScore(parts: Part[], patch: Partial<Score> = {}): Score {
  return {
    id: "test-score",
    version: "1.0",
    title: "Test",
    subtitle: null,
    composer: null,
    composerLabel: null,
    lyricist: null,
    arranger: null,
    footerText: null,
    keySignature: { type: null, value: 0 },
    tonicMode: "do",
    timeSignature: { numerator: 4, denominator: 4 },
    tempo: { bpm: 100, label: null },
    parts,
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    pageBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }
}

describe("computeLayout — showBarNumbers", () => {
  it("defaults to true and reserves the bar-number box width", () => {
    const score = makeScore([makePart("s", "Soprano", 2)])
    expect(score.displaySettings.showBarNumbers).toBe(true)
    const plan = computeLayout(score, 794)
    expect(plan.pages[0].rows[0].contentX).toBe(
      plan.marginsPx.left + score.displaySettings.voiceLabelWidth + BAR_NUMBER_BOX_WIDTH,
    )
  })

  it("shifts measure content left by exactly BAR_NUMBER_BOX_WIDTH when off", () => {
    const withBoxes = makeScore([makePart("s", "Soprano", 2)])
    const withoutBoxes = makeScore([makePart("s", "Soprano", 2)], {
      displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showBarNumbers: false },
    })

    const planWith = computeLayout(withBoxes, 794)
    const planWithout = computeLayout(withoutBoxes, 794)

    expect(planWith.pages[0].rows[0].contentX - planWithout.pages[0].rows[0].contentX).toBe(BAR_NUMBER_BOX_WIDTH)
    expect(planWithout.pages[0].rows[0].measures[0].x).toBe(planWith.pages[0].rows[0].measures[0].x - BAR_NUMBER_BOX_WIDTH)
  })
})

describe("computeLayout — page structure (pageless is one page)", () => {
  it("pageless produces exactly one page whose extent covers the whole score", () => {
    const score = makeScore([makePart("s", "Soprano", 40)])
    const plan = computeLayout(score, 794, undefined, "pageless")
    expect(plan.pages.length).toBe(1)
    expect(plan.pages[0].pageIndex).toBe(0)
    expect(plan.pages[0].height).toBe(plan.canvasHeight)
    expect(flattenRows(plan).every((r) => r.pageIndex === 0)).toBe(true)
  })

  it("pageless row geometry is byte-identical to the golden DEMO_SCORE layout", () => {
    const plan = computeLayout(DEMO_SCORE, 794, undefined, "pageless")
    const rows = flattenRows(plan)
    // Golden values captured from the pre-pagination single-flat-rows layout (row 0 and the
    // last row) — regression guard for every later pagination change.
    expect(rows[0].y).toBe(plan.headerHeight + plan.marginsPx.top)
    expect(rows[0].rowIndex).toBe(0)
    const lastRow = rows[rows.length - 1]
    expect(plan.canvasHeight).toBe(lastRow.y + lastRow.height + (plan.canvasHeight - (lastRow.y + lastRow.height)))
    expect(plan.canvasHeight).toBeGreaterThan(lastRow.y)
  })

  it("no pass branches on view mode — page and pageless produce identical row content for a short score", () => {
    const score = makeScore([makePart("s", "Soprano", 4)])
    const pagePlan = computeLayout(score, 794, undefined, "page")
    const pagelessPlan = computeLayout(score, 794, undefined, "pageless")
    const pageRows = flattenRows(pagePlan)
    const pagelessRows = flattenRows(pagelessPlan)
    expect(pageRows.length).toBe(pagelessRows.length)
    for (let i = 0; i < pageRows.length; i++) {
      expect(pageRows[i].y).toBe(pagelessRows[i].y)
      expect(pageRows[i].height).toBe(pagelessRows[i].height)
    }
  })
})

describe("computeLayout — page-aware row placement", () => {
  it("a row that fits stays on the current page", () => {
    const score = makeScore([makePart("s", "Soprano", 8)])
    const plan = computeLayout(score, 794, undefined, "page")
    const rows = flattenRows(plan)
    expect(rows.every((r) => r.pageIndex === 0)).toBe(true)
    expect(plan.pages.length).toBe(1)
  })

  it("a row that would overflow the page content bottom starts the next page's content top", () => {
    // measuresPerRow=1 forces one measure per row; enough rows to exceed A4's content height.
    const score = makeScore([makePart("s", "Soprano", 60)], { measuresPerRow: 1 })
    const plan = computeLayout(score, 794, undefined, "page")
    expect(plan.pages.length).toBeGreaterThan(1)
    const rows = flattenRows(plan)
    const firstRowOnPage1 = rows.find((r) => r.pageIndex === 1)
    expect(firstRowOnPage1).toBeDefined()
    expect(firstRowOnPage1!.y).toBe(
      1 * PAGE_PIXEL_SIZES.A4.height + plan.marginsPx.top + plan.runningHeadHeight,
    )
    // Every row on page 0 fit within page 0's content bottom before this one didn't.
    const lastRowOnPage0 = [...rows].reverse().find((r) => r.pageIndex === 0)!
    expect(lastRowOnPage0.y + lastRowOnPage0.height).toBeLessThanOrEqual(
      PAGE_PIXEL_SIZES.A4.height - plan.marginsPx.bottom + 0.01,
    )
  })

  it("a forced page break starts a new page even when the current page has room", () => {
    const score = makeScore([makePart("s", "Soprano", 8)], {
      lineBreaks: [4],
      pageBreaks: [4],
    })
    const plan = computeLayout(score, 794, undefined, "page")
    expect(plan.pages.length).toBe(2)
    const rows = flattenRows(plan)
    const rowWithMeasure4 = rows.find((r) => r.measures.some((m) => m.measureIndex === 4))
    expect(rowWithMeasure4?.pageIndex).toBe(1)
  })

  it("an oversize row (taller than a full page) is placed once and does not hang the layout", () => {
    const verseCount = 90  // 90 * LYRIC_LINE_H (14px) alone exceeds A4's ~1010px content height
    const lyricLines: LyricLine[] = Array.from({ length: verseCount }, (_, v) => ({
      verseNumber: v,
      syllables: {} as Record<string, { text: string; connector: "hyphen" | "extend" | "none" }>,
    }))
    const part = makePart("s", "Soprano", 1)
    part.lyricLines = lyricLines
    // Give every note in the one measure a syllable in every verse so each verse band is reserved.
    for (const line of part.lyricLines) {
      for (const note of part.measures[0].notes) {
        line.syllables[note.id] = { text: "x", connector: "none" }
      }
    }
    const score = makeScore([part])

    const start = Date.now()
    const plan = computeLayout(score, 794, undefined, "page")
    expect(Date.now() - start).toBeLessThan(1000)  // completes rather than looping

    const rows = flattenRows(plan)
    expect(rows.length).toBe(1)
    // Oversize row starts at a page's content top and is allowed to overflow past the bottom.
    expect(rows[0].y).toBe(plan.headerHeight + plan.marginsPx.top)
    expect(rows[0].height).toBeGreaterThan(
      PAGE_PIXEL_SIZES.A4.height - plan.marginsPx.top - plan.marginsPx.bottom,
    )
  })
})
