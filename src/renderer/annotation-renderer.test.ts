import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { cumulativeQuartersBeforeMeasure, renderAnnotations } from "./annotation-renderer"
import { computeLayout, ANNOTATION_FONT_SCALE } from "./layout"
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
