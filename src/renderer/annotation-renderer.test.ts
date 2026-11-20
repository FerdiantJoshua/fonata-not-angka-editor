import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { cumulativeQuartersBeforeMeasure, renderAnnotations } from "./annotation-renderer"
import { computeLayout, flattenRows, rehearsalBoxHeight, ANNOTATION_FONT_SCALE } from "./layout"
import { renderBarlines } from "./barline-renderer"
import { MEASURE_LEFT_PAD } from "@/src/model"
import type { Annotation } from "@/src/model"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"

describe("cumulativeQuartersBeforeMeasure", () => {
  it("counts full bars at the meter's length", () => {
    const score = makeTestScore([makeTestPart("s", "S", 3)])
    expect(cumulativeQuartersBeforeMeasure(score)).toEqual([0, 4, 8])
  })

  it("counts a pickup bar at its own length so later bars stay in left-to-right order", () => {
    const score = makeTestScore([makeTestPart("s", "S", 3)])
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: { numerator: 2, denominator: 4 } }
    score.measureProperties[2] = { ...score.measureProperties[2], partialLength: { numerator: 2, denominator: 4 } }
    expect(cumulativeQuartersBeforeMeasure(score)).toEqual([0, 2, 6])
  })
})

describe("modulation cue marks (Pass 11)", () => {
  type Props = { children?: unknown; x?: number; width?: number; "data-hit"?: string; r?: number; cy?: number }

  function cueScore(value: string, type: "modulationCue" | "text" = "modulationCue") {
    const score = makeTestScore([makeTestPart("s", "S", 2)])
    score.annotations = [{ id: "a1", partId: null, measureIndex: 0, noteId: null, endNoteId: null, type, value, italic: true }]
    return score
  }
  function draw(value: string, type: "modulationCue" | "text" = "modulationCue") {
    const score = cueScore(value, type)
    const plan = computeLayout(score, 794)
    const editorState = { mode: "select" as const, cursorPosition: null, selectedAnnotationId: null, annotationBand: "part" as const }
    return renderAnnotations(plan, score, editorState).flat() as ReactElement<Props>[]
  }
  const ofType = (elements: ReactElement<Props>[], type: string) => elements.filter((element) => element.type === type)
  const texts = (elements: ReactElement<Props>[]) => ofType(elements, "text").map((element) => String(element.props.children))

  it("[5/=1] draws a stroke through the 5 and no slash character", () => {
    const elements = draw("[5/=1]")
    expect(texts(elements)).toEqual(["[", "5", "=1]"])
    expect(ofType(elements, "line")).toHaveLength(1)
  })

  it("1.. draws two circles above the numeral", () => {
    const elements = draw("1..")
    const circles = ofType(elements, "circle")
    const baselineY = (ofType(elements, "text")[0] as ReactElement<{ y: number }>).props.y
    expect(circles).toHaveLength(2)
    for (const circle of circles) expect(circle.props.cy!).toBeLessThan(baselineY)
  })

  it(".5 draws one circle below the numeral", () => {
    const elements = draw(".5")
    const circles = ofType(elements, "circle")
    const baselineY = (ofType(elements, "text")[0] as ReactElement<{ y: number }>).props.y
    expect(circles).toHaveLength(1)
    expect(circles[0].props.cy!).toBeGreaterThan(baselineY)
  })

  it("a plain cue keeps the one-<text> path", () => {
    const elements = draw("[5=3]")
    expect(texts(elements)).toEqual(["[5=3]"])
    expect(ofType(elements, "line")).toHaveLength(0)
    expect(ofType(elements, "circle")).toHaveLength(0)
  })

  it("a text annotation is never parsed", () => {
    const elements = draw("5. rit", "text")
    expect(texts(elements)).toEqual(["5. rit"])
    expect(ofType(elements, "circle")).toHaveLength(0)
  })

  it("every drawn element carries the annotation's data-hit, and the hit rect spans the drawn width", () => {
    const elements = draw(".5/ x")
    const hitRect = ofType(elements, "rect")[0]
    for (const element of elements.filter((e) => e.type !== "rect")) expect(element.props["data-hit"]).toBe(hitRect.props["data-hit"])
    const segmentTexts = ofType(elements, "text")
    const lastText = segmentTexts[segmentTexts.length - 1]
    // No canvas under test, so measureText falls back to length × size × 0.5.
    const annotationFontSize = DEFAULT_DISPLAY_SETTINGS.fontSize * ANNOTATION_FONT_SCALE
    const drawnRight = lastText.props.x! + String(lastText.props.children).length * annotationFontSize * 0.5
    const selectionPad = 2
    expect(hitRect.props.x! + hitRect.props.width! - selectionPad).toBeCloseTo(drawnRight)
  })
})

describe("rehearsal marks (Pass 11)", () => {
  type BoxProps = { x: number; y: number; width: number; height: number; stroke: string; "data-hit": string }
  type TextProps = { x: number; y: number; fontWeight: string; fontStyle: string; textAnchor: string; children: string }

  const systemMark = (id: string, measureIndex: number, type: Annotation["type"], value: string): Annotation =>
    ({ id, partId: null, measureIndex, noteId: null, endNoteId: null, type, value, italic: false })
  const SELECT = { mode: "select" as const, cursorPosition: null, selectedAnnotationId: null, annotationBand: "part" as const }

  function draw(annotations: Annotation[]) {
    const score = makeTestScore([makeTestPart("s", "S", 8)], { annotations })
    const plan = computeLayout(score, 794)
    const elements = renderAnnotations(plan, score, SELECT).flat() as ReactElement[]
    const byKey = (key: string) => elements.find((element) => element.key === key)
    return { score, plan, rows: flattenRows(plan), elements, byKey }
  }

  it("draws bold upright text inside a box at the top of the row", () => {
    const { rows, byKey } = draw([systemMark("r1", 4, "rehearsal", "B")])
    const box = byKey("rehearsal-box-r1")!.props as BoxProps
    const text = byKey("rehearsal-r1")!.props as TextProps
    const row = rows[1]
    const boxHeight = rehearsalBoxHeight(DEFAULT_DISPLAY_SETTINGS.fontSize)

    expect(box.y).toBe(row.rehearsalBandTop)
    expect(box.y).toBe(row.bandStackTop)
    expect(box.height).toBe(boxHeight)
    expect(box.width).toBeGreaterThanOrEqual(boxHeight)
    expect(box.stroke).not.toBe("none")
    expect(text.children).toBe("B")
    expect(text.fontWeight).toBe("bold")
    expect(text.fontStyle).toBe("normal")
    expect(text.x).toBeGreaterThan(box.x)
    expect(text.x).toBeLessThan(box.x + box.width)
    expect(text.y).toBeGreaterThan(box.y)
    expect(text.y).toBeLessThan(box.y + box.height)
  })

  it("starts at the same x as a segno, with the segno lower in the system band", () => {
    const { rows, byKey } = draw([systemMark("r1", 4, "rehearsal", "B"), systemMark("n1", 4, "navigation", "segno")])
    const box = byKey("rehearsal-box-r1")!.props as BoxProps
    const segno = byKey("ann-n1")!.props as TextProps
    const measure = rows[1].measures[0]
    expect(box.x).toBe(measure.x + MEASURE_LEFT_PAD)
    expect(segno.x).toBe(box.x)
    expect(segno.textAnchor).toBe("start")
    expect(box.y + box.height).toBeLessThanOrEqual(rows[1].labelBandTop)
    expect(rows[1].systemAnnotationTop!).toBeGreaterThan(box.y + box.height)
  })

  it("box and text share the mark's data-hit, so a click selects it", () => {
    const { byKey } = draw([systemMark("r1", 0, "rehearsal", "A")])
    expect((byKey("rehearsal-box-r1")!.props as BoxProps)["data-hit"]).toBe("annotation:r1")
    expect((byKey("rehearsal-r1")!.props as { "data-hit": string })["data-hit"]).toBe("annotation:r1")
  })

  it("leaves the bar-number box where it was: same size, same x, still at the row top", () => {
    const boxesOf = (annotations: Annotation[]) => {
      const score = makeTestScore([makeTestPart("s", "S", 8)], { annotations })
      const plan = computeLayout(score, 794)
      const rects = (renderBarlines(plan, score).flat() as ReactElement[])
        .filter((element) => /^barnum-r\d+-rect$/.test(String(element.key)))
        .map((element) => element.props as BoxProps)
      return { rects, rows: flattenRows(plan) }
    }
    const bare = boxesOf([])
    const marked = boxesOf([systemMark("r1", 4, "rehearsal", "B")])
    expect(marked.rects).toHaveLength(bare.rects.length)
    marked.rects.forEach((rect, index) => {
      expect(rect.x).toBe(bare.rects[index].x)
      expect(rect.width).toBe(bare.rects[index].width)
      expect(rect.height).toBe(bare.rects[index].height)
      expect(rect.y).toBe(marked.rows[index].barNumberBoxTop)
    })
  })
})

describe("hairpins (Pass 11, v36)", () => {
  type LineProps = { x1: number; x2: number; y1: number }
  const editorState = { mode: "select" as const, cursorPosition: null, selectedAnnotationId: null, annotationBand: "part" as const }
  function hairpinLines(annotations: Annotation[], score = makeTestScore([makeTestPart("s", "S", 1)])) {
    score.annotations = annotations
    const plan = computeLayout(score, 794)
    const lines = (renderAnnotations(plan, score, editorState).flat() as ReactElement<LineProps>[])
      .filter((element) => element.type === "line" && String(element.key).startsWith("hairpin-"))
    return { lines, plan }
  }

  it("a single-note hairpin runs to the right edge of its note's slot", () => {
    const score = makeTestScore([makeTestPart("s", "S", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    const { lines, plan } = hairpinLines([{ id: "h", partId: "s", measureIndex: 0, noteId, endNoteId: noteId, type: "hairpin", value: "cresc", italic: false }], score)
    const noteLayout = flattenRows(plan)[0].measures[0].noteLayouts[noteId]
    expect(lines[0].props.x2).toBeCloseTo(noteLayout.slotX + noteLayout.slotWidth)
  })

  it("p < mf: the hairpin shares the dynamics' line and stops short of their text", () => {
    const score = makeTestScore([makeTestPart("s", "S", 1)])
    const ids = score.parts[0].measures[0].notes.map((note) => note.id)
    const { lines } = hairpinLines([
      { id: "p", partId: "s", measureIndex: 0, noteId: ids[0], endNoteId: null, type: "dynamic", value: "p", italic: true },
      { id: "h", partId: "s", measureIndex: 0, noteId: ids[0], endNoteId: ids[3], type: "hairpin", value: "cresc", italic: false },
      { id: "mf", partId: "s", measureIndex: 0, noteId: ids[3], endNoteId: null, type: "dynamic", value: "mf", italic: true },
    ], score)
    const plan = computeLayout(score, 794)
    const row = flattenRows(plan)[0]
    const pText = (renderAnnotations(plan, score, editorState).flat() as ReactElement<{ x: number; y: number }>[]).find((element) => element.key === "ann-p")!
    // Same line: the wedge's centre line sits within one line of the dynamic's baseline.
    expect(Math.abs(lines[0].props.y1 - pText.props.y)).toBeLessThan(ANNOTATION_FONT_SCALE * score.displaySettings.fontSize)
    expect(lines[0].props.x1).toBeGreaterThan(pText.props.x)
    expect(lines[0].props.x2).toBeLessThan(row.measures[0].noteLayouts[ids[3]].slotX)
  })
})
