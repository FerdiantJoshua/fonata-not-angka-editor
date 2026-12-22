import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { makeRest, createMeasureProperty } from "@/src/model/accessors"
import { addMidBarBreak, setMidBarBreakBarline } from "@/src/model/mutations"
import { BAR_NUMBER_BOX_WIDTH, DEMO_SCORE } from "@/src/model"
import type { Note, Part, PrintFinishingField, Score } from "@/src/model/types"
import { assertTickAlignment, computeLayout, flattenRows, headerTempoLineHeight, type LayoutPlan, type RowLayout } from "./layout"
import { footerOverhang } from "./header-renderer"
import { applyPrintFinishing, shiftRowY, PRINT_MAX_ROW_GAP_PX } from "./print-finishing"

const PAGE_WIDTH = 794
type Settings = Partial<Record<PrintFinishingField, boolean>>
// Lays out `input`, then applies the given print finishing settings to the finished plan.
const finish = (plan: LayoutPlan, input: Score, settings: Settings, viewMode: "page" | "pageless" = "page") =>
  applyPrintFinishing(plan, { ...input, displaySettings: { ...input.displaySettings, ...settings } }, viewMode)

const note = (degree: number): Note => ({ ...makeRest("quarter"), type: "note", degree: degree as Note["degree"] })
const eighth = (): Note => ({ ...makeRest("eighth"), type: "note", degree: 1 })
// `count` bars; bar i holds more (and so wider) notes when `busy(i)`.
function part(id: string, count: number, busy: (index: number) => boolean = () => false): Part {
  const result = makePart(id, id.toUpperCase(), count)
  result.measures = Array.from({ length: count }, (_, i) => ({
    notes: busy(i) ? Array.from({ length: 8 }, eighth) : [note(1), note(2), note(3), note(4)],
  }))
  return result
}
function score(bars: number, perRow: number, busy?: (index: number) => boolean): Score {
  return { ...makeScore([part("s", bars, busy)]), measuresPerRow: perRow }
}
const layout = (input: Score) => computeLayout(input, PAGE_WIDTH)
const rightEdge = (plan: LayoutPlan) => plan.canvasWidth - plan.marginsPx.right
const rowEnd = (row: RowLayout) => { const last = row.measures[row.measures.length - 1]; return last.x + last.width }
const barsPerRow = (plan: LayoutPlan) => plan.pages.map((page) => page.rows.map((row) => row.measures.map((m) => m.measureIndex)))
const rowsOf = (input: Score, settings: Settings) => flattenRows(finish(layout(input), input, settings))
const barlineXs = (row: RowLayout) => row.measures.map((m) => m.x + m.width)

describe("print finishing: stretch", () => {
  it("ends every row but the last at the right margin, without touching the input or the packing", () => {
    const input = { ...makeScore([part("s", 7), part("a", 7), part("t", 7), part("b", 7)]), measuresPerRow: 2 }
    const plan = layout(input)
    const before = JSON.stringify(plan.pages)
    const printed = finish(plan, input, { stretchRows: true })
    const rows = flattenRows(printed)
    for (const row of rows.slice(0, -1)) expect(rowEnd(row)).toBeCloseTo(rightEdge(plan))
    expect(rowEnd(rows[rows.length - 1])).toBeCloseTo(rowEnd(flattenRows(plan)[rows.length - 1]))
    expect(barsPerRow(printed)).toEqual(barsPerRow(plan))
    expect(JSON.stringify(plan.pages)).toBe(before)
    expect(() => assertTickAlignment(printed)).not.toThrow()
  })
  it("does nothing with every setting off", () => {
    const input = score(4, 2)
    const plan = layout(input)
    expect(finish(plan, input, {})).toBe(plan)
  })
})

describe("print finishing: line up barlines", () => {
  const align = { alignBarlines: true }

  it("gives column N one width across a group, including the last row", () => {
    const rows = rowsOf(score(8, 2, (i) => i === 2), align)
    for (const row of rows) expect(barlineXs(row)).toEqual(barlineXs(rows[0]))
  })
  it("lines up tail, bar and head rows", () => {
    let input = score(9, 9)
    input.measureProperties = input.measureProperties.map((p) => ({ ...p }))
    for (const index of [1, 3, 5]) input = addMidBarBreak(input, index, 6, "line").score
    const rows = rowsOf({ ...input, lineBreaks: [] }, align).filter((row) => row.measures.length === 3)
    expect(rows).toHaveLength(2)
    expect(barlineXs(rows[1])).toEqual(barlineXs(rows[0]))
  })
  it("leaves a group alone when the shared columns pass the margin", () => {
    const input = { ...score(4, 2, (i) => i === 0 || i === 3), lineBreaks: [] }
    input.displaySettings = { ...input.displaySettings, margins: { top: 10, bottom: 10, left: 55, right: 55 } }
    const plan = layout(input)
    const printed = flattenRows(finish(plan, input, align))
    expect(printed).toHaveLength(2)
    expect(printed.map(barlineXs)).toEqual(flattenRows(plan).map(barlineXs))
    const stretched = rowsOf(input, { alignBarlines: true, stretchRows: true })
    expect(rowEnd(stretched[0])).toBeCloseTo(rightEdge(plan))
    expect(stretched.map((row) => row.measures.map((m) => m.measureIndex))).toEqual([[0, 1], [2, 3]])
  })

  const boundaries: [string, (input: Score) => void][] = [
    ["a double barline", (s) => { s.measureProperties[3] = { ...createMeasureProperty("double") } }],
    ["a repeat end", (s) => { s.measureProperties[3] = { ...s.measureProperties[3], repeatEnd: true } }],
    ["a repeat start", (s) => { s.measureProperties[4] = { ...s.measureProperties[4], repeatStart: true } }],
    ["a key change", (s) => { s.measureProperties[4] = { ...s.measureProperties[4], keyChange: { key: "G", tonicMode: "do" } } }],
    ["a meter change", (s) => { s.measureProperties[4] = { ...s.measureProperties[4], timeSignatureChange: { numerator: 4, denominator: 4 } } }],
  ]
  it.each(boundaries)("starts a new group at %s", (_, mark) => {
    const input = score(8, 2, (i) => i === 6)
    mark(input)
    const rows = rowsOf(input, align)
    expect(barlineXs(rows[0])).toEqual(barlineXs(rows[1]))
    expect(barlineXs(rows[2])).toEqual(barlineXs(rows[3]))
    expect(barlineXs(rows[1])).not.toEqual(barlineXs(rows[2]))
  })
  it("treats a mid-bar break's double barline as the row's closing barline", () => {
    const broken = addMidBarBreak({ ...score(3, 1, (i) => i === 0), lineBreaks: [] }, 2, 4, "line").score
    const plain = rowsOf(broken, align)
    expect(plain[3].measures[0].width).toBeCloseTo(plain[0].measures[0].width)
    const double = rowsOf(setMidBarBreakBarline(broken, 2, "double").score, align)
    expect(double[2].measures[0].width).toBeCloseTo(double[0].measures[0].width)
    expect(double[3].measures[0].width).toBeLessThan(double[0].measures[0].width)
  })
})

describe("print finishing: label column", () => {
  const freed = { stretchRows: true, hidePartLabels: true }

  it("moves the rows left when labels and verse numbers are both off", () => {
    for (const showBarNumbers of [true, false]) {
      const input = score(4, 2)
      input.displaySettings = { ...input.displaySettings, showBarNumbers }
      const plan = layout(input)
      const printed = finish(plan, input, freed)
      const contentX = plan.marginsPx.left + (showBarNumbers ? BAR_NUMBER_BOX_WIDTH : 0)
      expect(flattenRows(printed)[0].contentX).toBe(contentX)
      expect(flattenRows(printed)[0].measures[0].x).toBe(contentX)
      expect(rowEnd(flattenRows(printed)[0])).toBeCloseTo(rightEdge(plan))
      expect(() => assertTickAlignment(printed)).not.toThrow()
    }
  })
  it("keeps the left edge with Stretch off or Verse numbers on", () => {
    const input = score(4, 2)
    const contentX = flattenRows(layout(input))[0].contentX
    expect(rowsOf(input, { hidePartLabels: true })[0].contentX).toBe(contentX)
    expect(rowsOf(input, { ...freed, showVerseNumbers: true })[0].contentX).toBe(contentX)
  })
})

// Every number that is an absolute y, by path.
function yValues(row: RowLayout): Record<string, number> {
  const out: Record<string, number> = {}
  const visit = (value: unknown, path: string) => {
    if (typeof value === "number") out[path] = value
    else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) visit(child, `${path}.${key}`)
  }
  for (const [key, value] of Object.entries(row)) {
    if (key === "measures") {
      row.measures.forEach((m, i) => Object.entries(m.noteLayouts).forEach(([id, n]) =>
        (["y", "topY", "lineYs", "bottomY"] as const).forEach((field) => visit(n[field], `${i}.${id}.${field}`))))
    } else if (/y$|top|bottom|baseline/i.test(key)) visit(value, key)
  }
  return out
}

describe("print finishing: vertical", () => {
  it("shiftRowY moves every y field and nothing else", () => {
    for (const row of flattenRows(computeLayout(DEMO_SCORE, PAGE_WIDTH))) {
      const moved = shiftRowY(row, 10)
      const before = yValues(row)
      const after = yValues(moved)
      expect(Object.keys(after)).toEqual(Object.keys(before))
      for (const key of Object.keys(before)) expect(after[key], key).toBeCloseTo(before[key] + 10)
      expect(moved.measures.map((m) => [m.x, m.width])).toEqual(row.measures.map((m) => [m.x, m.width]))
      expect(moved.height).toBe(row.height)
    }
  })
  it("moves page 1 up by the freed tempo line", () => {
    const input = score(40, 1)
    const plan = layout(input)
    const printed = finish(plan, input, { keyTempoOneLine: true })
    const freedLine = headerTempoLineHeight(input.displaySettings.fontSize)
    expect(printed.pages[0].rows[0].y).toBeCloseTo(plan.pages[0].rows[0].y - freedLine)
    expect(printed.pages[1].rows[0].y).toBe(plan.pages[1].rows[0].y)
  })

  const fill = { fillPageHeight: true }
  const gaps = (rows: RowLayout[], original: RowLayout[]) => rows.slice(1).map((row, i) => (row.y - rows[i].y) - (original[i + 1].y - original[i].y))
  const bottom = (plan: LayoutPlan, pageIndex: number) => plan.pages[pageIndex].y + plan.pages[pageIndex].height - plan.marginsPx.bottom

  it("ends a nearly full page at the content bottom with equal gaps, and caps the last page", () => {
    const input = score(40, 1)
    const plan = layout(input)
    const printed = finish(plan, input, fill)
    const rows = printed.pages[0].rows
    const last = rows[rows.length - 1]
    const added = gaps(rows, plan.pages[0].rows)
    expect(added[0]).toBeLessThan(PRINT_MAX_ROW_GAP_PX)
    const clearance = footerOverhang(input.displaySettings.fontSize)
    expect(clearance).toBeGreaterThan(0)
    expect(last.y + last.height).toBeCloseTo(bottom(plan, 0) - clearance)
    for (const gap of added) expect(gap).toBeCloseTo(added[0])
    const lastPage = printed.pages.length - 1
    const before = lastPage - 1
    expect(gaps(printed.pages[lastPage].rows, plan.pages[lastPage].rows)[0] ?? 0)
      .toBeLessThanOrEqual(gaps(printed.pages[before].rows, plan.pages[before].rows)[0] + 0.001)
    expect(barsPerRow(printed)).toEqual(barsPerRow(plan))
  })
  it("does nothing in pageless view", () => {
    const input = score(3, 1)
    const plan = computeLayout(input, PAGE_WIDTH, undefined, "pageless")
    expect(finish(plan, input, fill, "pageless")).toBe(plan)
  })
  it("caps the gap on a page with few rows and leaves a one-row page alone", () => {
    const three = score(3, 1)
    const plan = layout(three)
    for (const gap of gaps(rowsOf(three, fill), flattenRows(plan))) expect(gap).toBeCloseTo(PRINT_MAX_ROW_GAP_PX)
    const one = score(1, 1)
    expect(rowsOf(one, fill)[0].y).toBe(flattenRows(layout(one))[0].y)
  })
})
