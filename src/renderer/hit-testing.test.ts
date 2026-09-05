import { describe, it, expect } from "vitest"
import { createMeasure } from "@/src/model/accessors/factory"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model/constants"
import type { Score, Part } from "@/src/model/types"
import { computeLayout } from "./layout"
import { hitTest, parseDataHit, slurHitValue, annotationHitValue, lyricHitValue, lineBreakHitValue, barlineHitValue } from "./hit-testing"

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

describe("hitTest", () => {
  it("resolves a note slot hit", () => {
    const part = makePart("s", "Soprano", 2)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const measure = row.measures[0]
    const firstNote = Object.values(measure.noteLayouts)[0]

    const region = hitTest(firstNote.x, firstNote.y - 2, plan, score)
    expect(region).toEqual({
      kind: "note",
      partId: "s",
      measureIndex: 0,
      noteIndex: 0,
      noteId: firstNote.noteId,
    })
  })

  it("clamps an empty-space click to the measure's last note", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const measure = row.measures[0]
    const layouts = Object.values(measure.noteLayouts).sort((a, b) => a.slotX - b.slotX)
    const last = layouts[layouts.length - 1]

    // Click just before the measure's right edge, past the last slot.
    const clickX = measure.x + measure.width - 1
    const region = hitTest(clickX, last.y - 2, plan, score)
    const expectedNoteIndex = part.measures[0].notes.findIndex((n) => n.id === last.noteId)
    expect(region).toEqual({
      kind: "note",
      partId: "s",
      measureIndex: 0,
      noteIndex: expectedNoteIndex,
      noteId: last.noteId,
    })
  })

  it("resolves a collapsed block hit", () => {
    const part = makePart("s", "Soprano", 4)
    let score = makeScore([part])
    score = {
      ...score,
      parts: [{
        ...part,
        measures: part.measures.map((m, i) =>
          i === 0 ? { ...m, collapsed: true, collapseGroupSize: 2 }
          : i === 1 ? { ...m, collapsed: true, collapseGroupSize: null }
          : m
        ),
      }],
    }
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const block = row.measures.find((m) => m.isCollapsedBlock)!
    const bandTop = row.partContentTops["s"]

    const region = hitTest(block.x + block.width / 2, bandTop + 2, plan, score)
    expect(region).toEqual({ kind: "collapsedBlock", partId: "s", measureIndex: 0 })
  })

  it("resolves the header block above the first row", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const region = hitTest(plan.marginsPx.left + 10, 5, plan, score)
    expect(region).toEqual({ kind: "header" })
  })

  it("resolves dead space outside the header's x-range", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const region = hitTest(-10, 5, plan, score)
    expect(region).toEqual({ kind: "deadSpace" })
  })

  it("resolves dead space below the last row", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const region = hitTest(400, plan.canvasHeight - 1, plan, score)
    expect(region).toEqual({ kind: "deadSpace" })
  })

  it("resolves dead space left of the row content (bar-number box column)", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const region = hitTest(row.contentX - 5, row.y + 5, plan, score)
    expect(region).toEqual({ kind: "deadSpace" })
  })

  it("resolves slot-edge boundaries to the correct neighboring note (no gap/overlap)", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const measure = row.measures[0]
    const layouts = Object.values(measure.noteLayouts).sort((a, b) => a.slotX - b.slotX)
    // Right at the boundary between slot 0 and slot 1: should resolve to slot 1 (>=).
    const boundaryX = layouts[1].slotX
    const region = hitTest(boundaryX, layouts[1].y - 2, plan, score)
    expect(region).toEqual({
      kind: "note",
      partId: "s",
      measureIndex: 0,
      noteIndex: 1,
      noteId: layouts[1].noteId,
    })
  })
})

describe("data-hit attribute round-trip", () => {
  it("parses a slur value", () => {
    expect(parseDataHit(slurHitValue("slur-1"))).toEqual({ kind: "slur", slurId: "slur-1" })
  })

  it("parses an annotation value", () => {
    expect(parseDataHit(annotationHitValue("ann-1"))).toEqual({ kind: "annotation", annotationId: "ann-1" })
  })

  it("parses a lyric value", () => {
    expect(parseDataHit(lyricHitValue("s", 1, "note-1"))).toEqual({
      kind: "lyric", partId: "s", verseIndex: 1, noteId: "note-1",
    })
  })

  it("parses a line-break value", () => {
    expect(parseDataHit(lineBreakHitValue(3))).toEqual({ kind: "lineBreak", measureIndex: 3 })
  })

  it("parses a barline value", () => {
    expect(parseDataHit(barlineHitValue(4))).toEqual({ kind: "barline", measureIndex: 4 })
  })

  it("returns null for unrecognized values", () => {
    expect(parseDataHit("bogus")).toBeNull()
    expect(parseDataHit("unknown:1")).toBeNull()
  })
})
