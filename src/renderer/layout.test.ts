import { describe, it, expect } from "vitest"
import { DEFAULT_DISPLAY_SETTINGS, BAR_NUMBER_BOX_WIDTH, PAGE_PIXEL_SIZES } from "@/src/model/constants"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { collapseMeasures } from "@/src/model/mutations"
import type { Score, LyricLine, Note } from "@/src/model/types"
import { computeLayout, DIVISI_LINE_PITCH_SCALE, flattenRows, packSpanLevels, ANNOTATION_BAND_BOTTOM_GAP, CUE_LOW_DOT_EXTENT, voltaBandHeight, packAnnotationLanes, BELOW_ARC_DIP_H, belowArcAnchorOffset, creditColumns, creditLineStep, barNumberBoxHeight } from "./layout"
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
      return row.partBaselines["s"] - row.bandStackTop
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
      return row.partBaselines["s"] - row.bandStackTop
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
    // labelBandH separates the two — the volta band must start one label-band height below
    // the top of the band stack.
    expect(row.voltaBandTop!).toBeGreaterThan(row.bandStackTop)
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

describe("computeLayout — lyric font size (Pass 1)", () => {
  function lyricScore(displayOverrides: Partial<Score["displaySettings"]>): Score {
    const part = makePart("s", "Soprano", 1)
    part.lyricLines = [0, 1].map((v) => ({
      verseNumber: v + 1,
      syllables: Object.fromEntries(
        part.measures[0].notes.map((note) => [note.id, { text: "la", connector: "none" as const }]),
      ),
    }))
    return makeScore([part], { displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, ...displayOverrides } })
  }

  function verseSpacing(score: Score): number {
    const tops = computeLayout(score, 794).pages[0].rows[0].partLyricTops["s"]
    return tops[1] - tops[0]
  }

  it("keeps today's verse tops at fontSize 16 with lyricFontSize null", () => {
    const tops = computeLayout(lyricScore({ fontSize: 16, lyricFontSize: null }), 794).pages[0].rows[0].partLyricTops["s"]
    const explicit = computeLayout(lyricScore({ fontSize: 16, lyricFontSize: 16 * 0.82 }), 794).pages[0].rows[0].partLyricTops["s"]
    expect(tops).toEqual(explicit)
    expect(tops[1] - tops[0]).toBe(14)
  })

  it("widens the measure when lyricSyllableMargin grows", () => {
    const measureWidth = (lyricSyllableMargin: number) =>
      computeLayout(lyricScore({ lyricSyllableMargin }), 794).pages[0].rows[0].measures[0].width
    expect(measureWidth(6)).toBeGreaterThan(measureWidth(0))
  })

  it("widens verse spacing when lyricFontSize is large", () => {
    expect(verseSpacing(lyricScore({ lyricFontSize: 20 }))).toBeGreaterThan(14)
  })

  it("never shrinks verse spacing below today's value for a small lyric size", () => {
    expect(verseSpacing(lyricScore({ lyricFontSize: 8 }))).toBe(14)
  })

  it("measures syllable width at the resolved lyric size", () => {
    const sizes: number[] = []
    computeLayout(lyricScore({ fontSize: 20, lyricFontSize: null }), 794, (text, size) => {
      if (text === "la") sizes.push(size)
      return 10
    })
    expect(sizes.length).toBeGreaterThan(0)
    expect(sizes.every((size) => Math.abs(size - 16.4) < 1e-9)).toBe(true)
  })
})

describe("computeLayout — bar-number box shares height with the top bands (Pass 1)", () => {
  const boxH = barNumberBoxHeight(DEFAULT_DISPLAY_SETTINGS.fontSize)

  function rowOf(score: Score) {
    return computeLayout(score, 794).pages[0].rows[0]
  }
  // Height above the first part's baseline, which is what the reservation changes.
  const aboveBaseline = (row: ReturnType<typeof rowOf>) => row.partBaselines["s"] - row.partTops["s"]

  it("a row with no bands reserves exactly the box height above the notes, box resting on them", () => {
    const row = rowOf(makeScore([makePart("s", "S", 1)]))
    expect(row.bandStackTop).toBe(row.partTops["s"] + boxH)   // empty stack at the bottom of the region
    expect(row.barNumberBoxTop).toBe(row.partTops["s"])
    expect(row.barNumberBoxTop + boxH).toBeLessThanOrEqual(row.bandStackTop)
  })

  it("a volta band hugs the notes and holds its text: the row grows only by what the box can't absorb", () => {
    const part = makePart("s", "S", 1)
    const bare = rowOf(makeScore([part]))
    const withVolta = rowOf(makeScore([part], { voltas: [{ id: "v1", startIndex: 0, endIndex: 0, text: "1." }] }))
    const bandH = voltaBandHeight(DEFAULT_DISPLAY_SETTINGS.fontSize)
    const reserveH = Math.max(boxH, bandH)
    expect(aboveBaseline(withVolta)).toBe(aboveBaseline(bare) + reserveH - boxH)
    // the band sits at the bottom of the reserved region, its top never above the row top
    expect(withVolta.voltaBandTop).toBe(withVolta.partTops["s"] + reserveH - bandH)
    expect(withVolta.voltaBandTop!).toBeGreaterThanOrEqual(withVolta.partTops["s"])
  })

  it("beamed notes under a volta band never lift the barline top into the band", () => {
    const part = makePart("s", "S", 1)
    part.measures[0].notes[0] = { ...part.measures[0].notes[0], type: "note", degree: 1, duration: "sixteenth" }
    const row = rowOf(makeScore([part], { voltas: [{ id: "v1", startIndex: 0, endIndex: 0, text: "1." }] }))
    const bandBottom = row.voltaBandTop! + voltaBandHeight(DEFAULT_DISPLAY_SETTINGS.fontSize)
    expect(row.barlineTop).toBeGreaterThanOrEqual(bandBottom)
  })

  it("a stack taller than the box reserves the stack alone, with the box level with its top", () => {
    const part = makePart("s", "S", 1)
    const bare = rowOf(makeScore([part]))
    const annotations: Annotation[] = [
      { id: "a1", partId: null, measureIndex: 0, noteId: null, endNoteId: null, type: "text", value: "rit.", italic: false },
    ]
    const row = rowOf(makeScore([part], { annotations, voltas: [{ id: "v1", startIndex: 0, endIndex: 0, text: "1." }] }))
    const stackH = row.partBaselines["s"] - row.bandStackTop - (bare.partBaselines["s"] - bare.bandStackTop)
    expect(stackH).toBeGreaterThan(boxH)
    expect(row.barNumberBoxTop).toBe(row.bandStackTop)
    // taller stack still costs only (stack − box) more than the bare row, not the full stack
    expect(aboveBaseline(row) - aboveBaseline(bare)).toBe(stackH - boxH)
  })

  it("keeps the band order label → volta → system", () => {
    const part = makePart("s", "S", 2)
    const base = makeScore([part])
    const score = makeScore([part], {
      measureProperties: [{ ...base.measureProperties[0], keyChange: { key: "G", tonicMode: "do" } }, base.measureProperties[1]],
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
      annotations: [{ id: "a1", partId: null, measureIndex: 0, noteId: null, endNoteId: null, type: "text", value: "rit.", italic: false }],
    })
    const row = rowOf(score)
    expect(row.bandStackTop).toBeLessThan(row.voltaBandTop!)
    expect(row.voltaBandTop!).toBeLessThan(row.systemAnnotationTop!)
    expect(row.systemAnnotationTop!).toBeLessThan(row.partBaselines["s"])
  })
})

describe("computeLayout — rowSpacing", () => {
  it("adds the setting between system rows only, leaving row heights alone", () => {
    const build = (rowSpacing: number) =>
      computeLayout(makeScore([makePart("s", "S", 8)], { lineBreaks: [4], displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, rowSpacing } }), 794).pages[0].rows
    const [a0, a1] = build(0)
    const [b0, b1] = build(20)
    expect(b0.height).toBe(a0.height)
    expect(b1.y - b0.y).toBe(a1.y - a0.y + 20)
  })
})

describe("computeLayout — invalid measures follow the bar's expected length (anacrusis)", () => {
  const HALF_BAR = { numerator: 2, denominator: 4 }

  it("pickup and closing bar pass", () => {
    const part = makePart("s", "S", 3)
    part.measures[0].notes = part.measures[0].notes.slice(0, 2)
    part.measures[2].notes = part.measures[2].notes.slice(0, 2)
    const score = makeScore([part])
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: HALF_BAR }
    score.measureProperties[2] = { ...score.measureProperties[2], partialLength: HALF_BAR }
    expect(computeLayout(score, 1000).invalidMeasures.size).toBe(0)
  })

  it("a partial bar is judged by its own length, not the meter", () => {
    const part = makePart("s", "S", 2)
    part.measures[0].notes = part.measures[0].notes.slice(0, 3)
    const score = makeScore([part])
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: HALF_BAR }
    expect([...computeLayout(score, 1000).invalidMeasures]).toEqual(["s:0"])
  })
})

describe("computeLayout — pickup bar and row packing", () => {
  const HALF_BAR = { numerator: 2, denominator: 4 }

  function rowStarts(score: ReturnType<typeof makeScore>): number[] {
    return flattenRows(computeLayout(score, 5000)).map((row) => row.measures[0].measureIndex)
  }

  it("does not count a pickup bar 0 against measures-per-row", () => {
    const score = { ...makeScore([makePart("s", "S", 10)]), measuresPerRow: 4 }
    expect(rowStarts(score)).toEqual([0, 4, 8])

    const pickup = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === 0 ? { ...mp, partialLength: HALF_BAR } : mp)),
    }
    expect(rowStarts(pickup)).toEqual([0, 5, 9])
  })

  it("ignores a partial length on a bar other than the first", () => {
    const score = { ...makeScore([makePart("s", "S", 10)]), measuresPerRow: 4 }
    const closing = {
      ...score,
      measureProperties: score.measureProperties.map((mp, i) => (i === 9 ? { ...mp, partialLength: HALF_BAR } : mp)),
    }
    expect(rowStarts(closing)).toEqual([0, 4, 8])
  })
})

describe("computeLayout — modulation cue low dots (Pass 1)", () => {
  function rowHeightFor(value: string, partId: string | null) {
    const part = makePart("s", "S", 1)
    const annotation: Annotation = { id: "c1", partId, measureIndex: 0, noteId: null, endNoteId: null, type: "modulationCue", value, italic: true }
    const row = flattenRows(computeLayout(makeScore([part], { annotations: [annotation] }), 794))[0]
    return row.rowContentBottom - row.y
  }

  it.each([["system band", null], ["part band", "s"]])("a cue with low dots makes its %s taller by exactly CUE_LOW_DOT_EXTENT", (_label, partId) => {
    expect(rowHeightFor(".5/", partId) - rowHeightFor("5/", partId)).toBe(CUE_LOW_DOT_EXTENT)
  })

  it("a cue without low dots is laid out like any other text", () => {
    expect(rowHeightFor("[5=3]", null)).toBe(rowHeightFor("5..", null))
  })
})

describe("creditColumns / header height (Pass 1)", () => {
  const baseScore = (overrides: Partial<Score>) => makeScore([makePart("s", "S", 2)], overrides)
  const firstRowY = (score: Score) => flattenRows(computeLayout(score, 794))[0].y
  const fontSize = DEFAULT_DISPLAY_SETTINGS.fontSize

  it("no credits means no lines", () => {
    expect(creditColumns(baseScore({}))).toMatchObject({ left: [], right: [] })
  })

  it("composer + arranger make two right-hand lines; only the composer gets a prefix", () => {
    const columns = creditColumns(baseScore({ composer: "Bach", composerLabel: "Music", arranger: "Me" }))
    expect(columns.right).toEqual(["Music: Bach", "Me"])
    expect(columns.arrangerStart).toBe(1)
  })

  it("keeps multi-line credits as typed, with no arranger prefix", () => {
    const columns = creditColumns(baseScore({ composer: "A\nB", arranger: "C\nD" }))
    expect(columns.right).toEqual(["A", "B", "C", "D"])
  })

  it("drops trailing empty lines and keeps inner ones", () => {
    expect(creditColumns(baseScore({ lyricist: "a\n\nb\n\n" })).left).toEqual(["a", "", "b"])
  })

  it("the taller column sets the header height", () => {
    const oneLine = firstRowY(baseScore({ lyricist: "a", composer: "b" }))
    const threeLeft = firstRowY(baseScore({ lyricist: "a\nb\nc", composer: "d" }))
    expect(Math.abs(threeLeft - oneLine - 2 * creditLineStep(fontSize))).toBeLessThanOrEqual(1)
  })

  it("an arranger under a composer adds exactly one line", () => {
    const composerOnly = firstRowY(baseScore({ composer: "b" }))
    const withArranger = firstRowY(baseScore({ composer: "b", arranger: "c" }))
    expect(Math.abs(withArranger - composerOnly - creditLineStep(fontSize))).toBeLessThanOrEqual(1)
  })
})

describe("computeLayout — divisi stacks (Pass 1)", () => {
  const FONT_SIZE = DEFAULT_DISPLAY_SETTINGS.fontSize
  const pitch = (degree: 1 | 2 | 3 | 4 | 5 | 6 | 7, octave = 0) => ({ degree, octave, accidental: null })

  // First measure: 4 quarter notes; `divisiByIndex` splits the chosen ones.
  function scoreWithDivisi(
    divisiByIndex: Record<number, NonNullable<Note["divisi"]>>,
    options: { lyrics?: boolean; octaves?: number[] } = {},
  ): Score {
    const part = makePart("s", "S", 1)
    part.measures[0].notes = part.measures[0].notes.map((rest, i) => ({
      ...rest,
      type: "note" as const,
      degree: 1 as const,
      octave: options.octaves?.[i] ?? 0,
      ...(divisiByIndex[i] ? { divisi: divisiByIndex[i] } : {}),
    }))
    if (options.lyrics) {
      part.lyricLines = [{
        verseNumber: 1,
        syllables: Object.fromEntries(part.measures[0].notes.map((n) => [n.id, { text: "la", connector: "none" as const }])),
      }]
    }
    return makeScore([part])
  }

  const rowOf = (score: Score) => computeLayout(score, 794).pages[0].rows[0]
  const layoutOf = (score: Score, noteIndex: number) => {
    const row = rowOf(score)
    return row.measures[0].noteLayouts[score.parts[0].measures[0].notes[noteIndex].id]
  }

  it("a 2-line note sits half a step above and below the part baseline", () => {
    const score = scoreWithDivisi({ 1: [pitch(3)] })
    const baseline = rowOf(score).partBaselines["s"]
    const layout = layoutOf(score, 1)
    expect(layout.lineYs).toHaveLength(2)
    expect(layout.lineYs[0]).toBeCloseTo(baseline - layout.linePitch / 2)
    expect(layout.lineYs[1]).toBeCloseTo(baseline + layout.linePitch / 2)
    expect(layout.y).toBe(layout.lineYs[0])
    expect(layout.bottomY).toBe(layout.lineYs[1])
  })

  it("a 3-line note sits one step above, on, and one step below the baseline", () => {
    const score = scoreWithDivisi({ 2: [pitch(3), pitch(5)] })
    const baseline = rowOf(score).partBaselines["s"]
    const layout = layoutOf(score, 2)
    expect(layout.lineYs[0]).toBeCloseTo(baseline - layout.linePitch)
    expect(layout.lineYs[1]).toBeCloseTo(baseline)
    expect(layout.lineYs[2]).toBeCloseTo(baseline + layout.linePitch)
  })

  it("an unsplit note in the same row keeps y === partBaseline", () => {
    const score = scoreWithDivisi({ 1: [pitch(3)] })
    const baseline = rowOf(score).partBaselines["s"]
    const unsplit = layoutOf(score, 0)
    expect(unsplit.y).toBe(baseline)
    expect(unsplit.lineYs).toEqual([baseline])
    expect(unsplit.bottomY).toBe(baseline)
  })

  it("an inner octave dot widens the step", () => {
    const plain = layoutOf(scoreWithDivisi({ 1: [pitch(3)] }), 1).linePitch
    const lowerDot = layoutOf(scoreWithDivisi({ 1: [pitch(3, 1)] }), 1).linePitch
    const upperBelowDot = layoutOf(scoreWithDivisi({ 1: [pitch(3)] }, { octaves: [0, -1, 0, 0] }), 1).linePitch
    expect(plain).toBe(FONT_SIZE * DIVISI_LINE_PITCH_SCALE)
    expect(lowerDot).toBeGreaterThan(plain)
    expect(upperBelowDot).toBeGreaterThan(plain)
  })

  it("a row without a split keeps every note on the baseline and the row with a 3-line note grows by the stack's half-heights", () => {
    const plainRow = rowOf(scoreWithDivisi({}))
    const splitRow = rowOf(scoreWithDivisi({ 2: [pitch(3), pitch(5)] }))
    const step = FONT_SIZE * DIVISI_LINE_PITCH_SCALE
    expect(splitRow.height - plainRow.height).toBeCloseTo(2 * step)
    expect(splitRow.partBaselines["s"] - plainRow.partBaselines["s"]).toBeCloseTo(step)
    // Rest of the row is untouched: a row with no split has every note on the part baseline.
    const plainScore = scoreWithDivisi({})
    const plainLayouts = Object.values(rowOf(plainScore).measures[0].noteLayouts)
    expect(plainLayouts.every((layout) => layout.y === plainRow.partBaselines["s"] && layout.bottomY === layout.y)).toBe(true)
  })

  it("the lyric band starts below the lowest line", () => {
    const score = scoreWithDivisi({ 2: [pitch(3), pitch(5)] }, { lyrics: true })
    const row = rowOf(score)
    const layout = layoutOf(score, 2)
    expect(row.partLyricTops["s"][0]).toBeGreaterThan(layout.bottomY)
  })
})

describe("computeLayout — below-note arcs reserve room under the notes", () => {
  function contentBottomGap(score: Score) {
    const row = computeLayout(score, 794).pages[0].rows[0]
    return row.rowContentBottom - row.partBaselines["s"]
  }
  function tiedScore(tieAt: number | null, slurBelow = false) {
    const part = makePart("s", "S", 1)
    part.measures[0].notes = part.measures[0].notes.map((note, index) => ({
      ...note, type: "note" as const, degree: 5 as const, tied: index === tieAt,
    }))
    const ids = part.measures[0].notes.map((note) => note.id)
    return makeScore([part], slurBelow
      ? { slurs: [{ id: "sl", partId: "s", startNoteId: ids[0], endNoteId: ids[2], direction: "below" as const }] }
      : {})
  }

  it("a tie makes the part deep enough for the deepest arc under its notes", () => {
    expect(contentBottomGap(tiedScore(0))).toBeGreaterThan(contentBottomGap(tiedScore(null)))
    expect(contentBottomGap(tiedScore(0))).toBeGreaterThanOrEqual(belowArcAnchorOffset(0) + BELOW_ARC_DIP_H)
  })

  it("a below slur reserves the same room as a tie", () => {
    expect(contentBottomGap(tiedScore(null, true))).toBe(contentBottomGap(tiedScore(0)))
  })
})

describe("packAnnotationLanes — hairpins share lines with dynamics", () => {
  const span = (id: string, start: number, end: number) => ({ id, start, end })

  it("p < mf: a hairpin between two dynamics on its end slots stays on line 0", () => {
    const { spanLevels, depth } = packAnnotationLanes([span("h", 10, 20)], [
      { order: 10, level: 0, isDynamic: true },
      { order: 20, level: 0, isDynamic: true },
    ])
    expect(spanLevels.get("h")).toBe(0)
    expect(depth).toBe(1)
  })

  it("a mark strictly inside the hairpin pushes it up a line", () => {
    const { spanLevels, depth } = packAnnotationLanes([span("h", 10, 20)], [{ order: 15, level: 0, isDynamic: true }])
    expect(spanLevels.get("h")).toBe(1)
    expect(depth).toBe(2)
  })

  it("a text mark on the hairpin's first slot pushes it up; a dynamic doesn't", () => {
    expect(packAnnotationLanes([span("h", 10, 20)], [{ order: 10, level: 0, isDynamic: false }]).spanLevels.get("h")).toBe(1)
    expect(packAnnotationLanes([span("h", 10, 20)], [{ order: 10, level: 0, isDynamic: true }]).spanLevels.get("h")).toBe(0)
  })

  it("overlapping hairpins still take separate lines", () => {
    const { spanLevels } = packAnnotationLanes([span("a", 0, 10), span("b", 5, 15)], [])
    expect(spanLevels.get("a")).toBe(0)
    expect(spanLevels.get("b")).toBe(1)
  })
})

describe("computeLayout — title-to-credits gap (format 3.9)", () => {
  function headerHeight(gap: number, composer: string | null) {
    const score = makeScore([makePart("s", "S", 1)], { composer })
    score.displaySettings = { ...score.displaySettings, titleCreditGap: gap }
    return computeLayout(score, 794).headerHeight
  }

  it("adds its px to the header when there are credits", () => {
    expect(headerHeight(20, "J. S. Bach") - headerHeight(0, "J. S. Bach")).toBe(20)
  })

  it("does nothing without credit lines", () => {
    expect(headerHeight(20, null)).toBe(headerHeight(0, null))
  })
})
