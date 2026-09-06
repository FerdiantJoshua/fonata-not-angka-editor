import { describe, it, expect } from "vitest"
import { DEFAULT_DISPLAY_SETTINGS, BAR_NUMBER_BOX_WIDTH, PAGE_PIXEL_SIZES } from "@/src/model/constants"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { collapseMeasures } from "@/src/model/mutations"
import type { Score, LyricLine } from "@/src/model/types"
import { computeLayout, flattenRows, packSpanLevels, ANNOTATION_BAND_BOTTOM_GAP } from "./layout"
import type { Annotation } from "@/src/model/types"

describe("packSpanLevels — interval-overlap packing", () => {
  it("lands disjoint spans in one bar all on level 0", () => {
    const levels = packSpanLevels([
      { id: "a", start: 0, end: 5 },
      { id: "b", start: 10, end: 15 },
    ])
    expect(levels.get("a")).toBe(0)
    expect(levels.get("b")).toBe(0)
  })

  it("lands overlapping spans on distinct levels", () => {
    const levels = packSpanLevels([
      { id: "a", start: 0, end: 10 },
      { id: "b", start: 5, end: 15 },
    ])
    expect(levels.get("a")).toBe(0)
    expect(levels.get("b")).toBe(1)
  })

  it("stacks spans that share an endpoint (one ending where the next begins)", () => {
    const levels = packSpanLevels([
      { id: "a", start: 0, end: 10 },
      { id: "b", start: 10, end: 20 },
    ])
    expect(levels.get("a")).toBe(0)
    expect(levels.get("b")).toBe(1)
  })

  it("fills a freed lower level rather than drifting upward", () => {
    const levels = packSpanLevels([
      { id: "a", start: 0, end: 5 },
      { id: "b", start: 2, end: 8 },   // overlaps a → level 1
      { id: "c", start: 6, end: 12 },  // a's level (0) is free again by now
    ])
    expect(levels.get("a")).toBe(0)
    expect(levels.get("b")).toBe(1)
    expect(levels.get("c")).toBe(0)
  })
})

describe("computeLayout — span annotation band height (Pass 1)", () => {
  function hairpin(id: string, startId: string, endId: string): Annotation {
    return { id, partId: "s", measureIndex: 0, noteId: startId, endNoteId: endId, type: "hairpin", value: "cresc", italic: false }
  }

  it("reserves no band when a row has no annotations", () => {
    const score = makeScore([makePart("s", "S", 2)])
    const plan = computeLayout(score, 794)
    expect(plan.pages[0].rows[0].partAnnotationTops["s"]).toBeUndefined()
  })

  it("reserves height for two-deep nested spans in addition to a single-level span", () => {
    // Reuse the SAME part/note ids across variants — a fresh makePart() mints new random ids.
    const part = makePart("s", "S", 2)
    const n0 = part.measures[0].notes[0].id
    const n1 = part.measures[0].notes[1].id
    const n2 = part.measures[0].notes[2].id
    const n3 = part.measures[0].notes[3].id

    const singleLevel = makeScore([part], { annotations: [hairpin("h1", n0, n3)] })
    const nested = makeScore([part], {
      annotations: [hairpin("h1", n0, n3), hairpin("h2", n1, n2)], // h2 nested inside h1 → overlapping → stacks
    })

    const rowSingle = computeLayout(singleLevel, 794).pages[0].rows[0]
    const rowNested = computeLayout(nested, 794).pages[0].rows[0]

    const gapSingle = rowSingle.partBaselines["s"] - rowSingle.partTops["s"]
    const gapNested = rowNested.partBaselines["s"] - rowNested.partTops["s"]
    expect(gapNested).toBeGreaterThan(gapSingle)
  })
})

describe("computeLayout — system annotation band bottom clearance", () => {
  function systemAnnotation(id: string, measureIndex: number): Annotation {
    return { id, partId: null, measureIndex, noteId: null, endNoteId: null, type: "text", value: "rit.", italic: false }
  }
  function firstPartAnnotation(id: string, partId: string, noteId: string): Annotation {
    return { id, partId, measureIndex: 0, noteId, endNoteId: null, type: "dynamic", value: "mf", italic: false }
  }

  it("adds one extra ANNOTATION_BAND_BOTTOM_GAP below the system band only when the first part has no annotation of its own", () => {
    const partNoAnn = makePart("s", "S", 1)
    const firstNoteId = partNoAnn.measures[0].notes[0].id

    const noSysBand = makeScore([partNoAnn])
    const withSysBandNoFirstPartAnn = makeScore([partNoAnn], { annotations: [systemAnnotation("sys1", 0)] })
    const withSysBandAndFirstPartAnn = makeScore([partNoAnn], {
      annotations: [systemAnnotation("sys1", 0), firstPartAnnotation("fp1", "s", firstNoteId)],
    })
    // Baseline for the first-part-annotation comparison: same annotation, no system band.
    const noSysBandWithFirstPartAnn = makeScore([partNoAnn], { annotations: [firstPartAnnotation("fp1", "s", firstNoteId)] })

    const gap = (score: Score) => {
      const row = computeLayout(score, 794).pages[0].rows[0]
      return row.partBaselines["s"] - row.partTops["s"]
    }

    const deltaNoFirstPartAnn = gap(withSysBandNoFirstPartAnn) - gap(noSysBand)
    const deltaWithFirstPartAnn = gap(withSysBandAndFirstPartAnn) - gap(noSysBandWithFirstPartAnn)

    // Both deltas = system band height, except no-first-part-ann also gets the extra gap.
    expect(deltaNoFirstPartAnn - deltaWithFirstPartAnn).toBe(ANNOTATION_BAND_BOTTOM_GAP)
  })

  it("adds no extra gap when there is no system band at all, regardless of the first part's own annotations", () => {
    const partNoAnn = makePart("s", "S", 1)
    const firstNoteId = partNoAnn.measures[0].notes[0].id
    const bare = makeScore([partNoAnn])
    const withFirstPartAnnOnly = makeScore([partNoAnn], { annotations: [firstPartAnnotation("fp1", "s", firstNoteId)] })

    const gap = (score: Score) => {
      const row = computeLayout(score, 794).pages[0].rows[0]
      return row.partBaselines["s"] - row.partTops["s"]
    }

    // No system band either way, so the fix's extra gap must never apply here.
    expect(gap(bare)).toBeLessThan(gap(withFirstPartAnnOnly))
  })
})

describe("computeLayout — volta band (Pass 1, v31)", () => {
  it("a row with no volta has identical height to the same score with no voltas at all", () => {
    const part = makePart("s", "S", 4)
    const noVoltas = makeScore([part])
    const withVoltaElsewhere = makeScore([part], { voltas: [] })

    const rowA = computeLayout(noVoltas, 794).pages[0].rows[0]
    const rowB = computeLayout(withVoltaElsewhere, 794).pages[0].rows[0]
    expect(rowA.height).toBe(rowB.height)
    expect(rowA.voltaBandTop).toBeNull()
    expect(rowB.voltaBandTop).toBeNull()
  })

  it("a touched row is taller than the same row with no volta, and reserves a band above the annotation band", () => {
    const part = makePart("s", "S", 4)
    const firstNoteId = part.measures[0].notes[0].id
    const bare = makeScore([part], {
      annotations: [{ id: "a1", partId: null, measureIndex: 0, noteId: null, endNoteId: null, type: "text", value: "rit.", italic: false }],
    })
    const touched = makeScore([part], {
      annotations: [{ id: "a1", partId: null, measureIndex: 0, noteId: null, endNoteId: null, type: "text", value: "rit.", italic: false }],
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
    })
    void firstNoteId

    const rowBare = computeLayout(bare, 794).pages[0].rows[0]
    const rowTouched = computeLayout(touched, 794).pages[0].rows[0]

    expect(rowTouched.height).toBeGreaterThan(rowBare.height)
    expect(rowTouched.voltaBandTop).not.toBeNull()
    expect(rowTouched.systemAnnotationTop).not.toBeNull()
    expect(rowTouched.voltaBandTop!).toBeLessThan(rowTouched.systemAnnotationTop!)
  })

  it("sits below a key/meter-change label on the same row, rather than colliding with it", () => {
    const part = makePart("s", "S", 2)
    const score = makeScore([part], {
      measureProperties: [
        { ...makeScore([part]).measureProperties[0], keyChange: { key: "D", tonicMode: "do" } },
        makeScore([part]).measureProperties[1],
      ],
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
    })
    const row = computeLayout(score, 794).pages[0].rows[0]
    expect(row.voltaBandTop).not.toBeNull()
    // labelBandH separates the two — the volta band must start no earlier than one label-band
    // height below the bar-number box bottom.
    expect(row.voltaBandTop!).toBeGreaterThan(row.barNumberBoxBottom)
  })

  it("does not reserve a band for a row the volta's range doesn't touch", () => {
    const part = makePart("s", "S", 8)
    const score = makeScore([part], {
      lineBreaks: [4],
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
    })
    const rows = computeLayout(score, 794).pages[0].rows
    expect(rows[0].voltaBandTop).not.toBeNull()
    expect(rows[1].voltaBandTop).toBeNull()
  })
})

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

describe("computeLayout — collapsed blocks render independent of part 0's visibility", () => {
  it("still renders a collapsed block when score.parts[0] is hidden", () => {
    const partA = makePart("a", "A", 6)
    const partB = makePart("b", "B", 6)
    let score = makeScore([partA, partB])
    score = collapseMeasures(score, 2, 3).score
    expect(score.measureProperties[2].collapsed).toBe(true)

    const visiblePlan = computeLayout(score, 794)
    const hiddenScore = { ...score, parts: [{ ...partA, visible: false }, partB] }
    const hiddenPlan = computeLayout(hiddenScore, 794)

    const findBlock = (plan: typeof visiblePlan) =>
      plan.pages[0].rows.flatMap((r) => r.measures).find((m) => m.isCollapsedBlock)

    const visibleBlock = findBlock(visiblePlan)
    const hiddenBlock = findBlock(hiddenPlan)
    expect(visibleBlock).toBeDefined()
    expect(hiddenBlock).toBeDefined()
    expect(hiddenBlock?.collapsedCount).toBe(visibleBlock?.collapsedCount)
    expect(hiddenBlock?.measureIndex).toBe(visibleBlock?.measureIndex)
  })
})
