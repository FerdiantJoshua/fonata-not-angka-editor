import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { computeLayout } from "./layout"
import { hitTest, parseDataHit, slurHitValue, annotationHitValue, lyricHitValue, lineBreakHitValue, barlineHitValue, chordHitValue } from "./hit-testing"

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
      voiceLine: 1,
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
      voiceLine: 1,
    })
  })

  it("resolves a collapsed block hit", () => {
    const part = makePart("s", "Soprano", 4)
    const score = makeScore([part])
    score.measureProperties[0] = { ...score.measureProperties[0], collapsed: true, collapseGroupSize: 2 }
    score.measureProperties[1] = { ...score.measureProperties[1], collapsed: true, collapseGroupSize: null }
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

  it("resolves the empty area under the last row of a short last page as header", () => {
    const part = makePart("s", "Soprano", 1)
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const region = hitTest(400, plan.canvasHeight - 1, plan, score)
    expect(region).toEqual({ kind: "header" })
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
      voiceLine: 1,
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

describe("hitTest — header region on every page", () => {
  const part = makePart("s", "Soprano", 60)
  const score = makeScore([part], { measuresPerRow: 1 })
  const plan = computeLayout(score, 794)
  const { left, right } = plan.marginsPx
  const midX = plan.canvasWidth / 2

  it("fixture spans at least three pages", () => {
    expect(plan.pages.length).toBeGreaterThanOrEqual(3)
  })

  it("keeps the page-1 title block as header", () => {
    expect(hitTest(midX, plan.marginsPx.top + 2, plan, score)).toEqual({ kind: "header" })
  })

  it("resolves a continuation page's running head as header", () => {
    const page = plan.pages[2]
    expect(hitTest(midX, page.y + plan.marginsPx.top + 5, plan, score)).toEqual({ kind: "header" })
  })

  it("resolves the footer of a full page as header", () => {
    const page = plan.pages[1]
    expect(hitTest(midX, page.y + page.height - 5, plan, score)).toEqual({ kind: "header" })
  })

  it("resolves a gap between two rows as dead space", () => {
    const [first, second] = plan.pages[1].rows
    const gapY = (first.y + first.height + second.y) / 2
    if (second.y > first.y + first.height) {
      expect(hitTest(midX, gapY, plan, score)).toEqual({ kind: "deadSpace" })
    }
  })

  it("resolves a click outside the margins as dead space, above the first row and below the last", () => {
    const page = plan.pages[2]
    expect(hitTest(left - 5, page.y + plan.marginsPx.top + 5, plan, score)).toEqual({ kind: "deadSpace" })
    expect(hitTest(plan.canvasWidth - right + 5, page.y + page.height - 5, plan, score)).toEqual({ kind: "deadSpace" })
  })

  it("still resolves a note click on a continuation page", () => {
    const row = plan.pages[2].rows[0]
    const note = Object.values(row.measures[0].noteLayouts)[0]
    expect(hitTest(note.x, note.y - 2, plan, score)).toMatchObject({ kind: "note", partId: "s" })
  })
})

describe("hitTest — divisi voice line", () => {
  const pitch = (degree: 1 | 2 | 3 | 4 | 5 | 6 | 7) => ({ degree, octave: 0, accidental: null })

  function buildSplit() {
    const part = makePart("s", "Soprano", 1)
    part.measures[0].notes = part.measures[0].notes.map((rest, i) => ({
      ...rest, type: "note" as const, degree: 1 as const, octave: 0,
      ...(i === 0 ? { divisi: [pitch(3)] } : i === 1 ? { divisi: [pitch(3), pitch(5)] } : {}),
    }))
    const score = makeScore([part])
    const plan = computeLayout(score, 794)
    const layouts = plan.pages[0].rows[0].measures[0].noteLayouts
    const at = (noteIndex: number) => layouts[part.measures[0].notes[noteIndex].id]
    return { score, plan, at }
  }
  const lineAt = (hit: ReturnType<typeof hitTest>) => (hit.kind === "note" ? hit.voiceLine : null)

  it("reports the lower numeral of a two-line note", () => {
    const { score, plan, at } = buildSplit()
    const nl = at(0)
    expect(lineAt(hitTest(nl.x, nl.lineYs[1] - 3, plan, score))).toBe(2)
    expect(lineAt(hitTest(nl.x, nl.lineYs[0] - 3, plan, score))).toBe(1)
  })

  it("a click between two lines resolves to the nearer one", () => {
    const { score, plan, at } = buildSplit()
    const nl = at(0)
    const nearUpper = (nl.lineYs[0] + nl.lineYs[1]) / 2 - 6 - 2
    const nearLower = (nl.lineYs[0] + nl.lineYs[1]) / 2 - 6 + 2
    expect(lineAt(hitTest(nl.x, nearUpper, plan, score))).toBe(1)
    expect(lineAt(hitTest(nl.x, nearLower, plan, score))).toBe(2)
  })

  it("an unsplit note is always line 1", () => {
    const { score, plan, at } = buildSplit()
    const nl = at(2)
    expect(lineAt(hitTest(nl.x, nl.y - 3, plan, score))).toBe(1)
    expect(lineAt(hitTest(nl.x, nl.y + 8, plan, score))).toBe(1)
  })

  it("the top numeral of a three-line note in the first part is reachable and is line 1; the bottom is line 3", () => {
    const { score, plan, at } = buildSplit()
    const nl = at(1)
    expect(lineAt(hitTest(nl.x, nl.lineYs[0] - 3, plan, score))).toBe(1)
    expect(lineAt(hitTest(nl.x, nl.lineYs[2] - 3, plan, score))).toBe(3)
  })
})

describe("chord hit kind", () => {
  it("round-trips a chord's measure and tick through its data-hit value", () => {
    expect(parseDataHit(chordHitValue(4, 55440))).toEqual({ kind: "chord", measureIndex: 4, tickOffset: 55440 })
    expect(parseDataHit(chordHitValue(0, 0))).toEqual({ kind: "chord", measureIndex: 0, tickOffset: 0 })
  })

  it("rejects malformed chord values", () => {
    expect(parseDataHit("chord:")).toBeNull()
    expect(parseDataHit("chord:3")).toBeNull()
    expect(parseDataHit("chord:x:10")).toBeNull()
    expect(parseDataHit("chord:1:2:3")).toBeNull()
  })
})
