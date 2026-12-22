import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { makeRest } from "@/src/model/accessors"
import type { Note, Part, Score, ScoreDisplaySettings } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"
import { renderHeader } from "./header-renderer"
import { renderVerseNumbers } from "./lyric-renderer"
import { renderAnnotations } from "./annotation-renderer"

const withSettings = (score: Score, settings: Partial<ScoreDisplaySettings>): Score => ({ ...score, displaySettings: { ...score.displaySettings, ...settings } })

type Props = Record<string, unknown>
const props = (element: ReactElement) => element.props as Props
// Text content, including <tspan> children.
const content = (node: unknown): string => {
  if (node === null || node === undefined || node === false) return ""
  if (Array.isArray(node)) return node.map(content).join("")
  return typeof node === "object" ? content((node as ReactElement<Props>).props.children) : String(node)
}
const note = (): Note => ({ ...makeRest("quarter"), type: "note", degree: 1 })

function sung(id: string, verses: number): Part {
  const part = makePart(id, id.toUpperCase(), 1)
  part.measures[0] = { notes: [note(), note(), note(), note()] }
  part.lyricLines = Array.from({ length: verses }, (_, i) => ({ verseNumber: i + 1, syllables: { [part.measures[0].notes[0].id]: { text: `la${i}`, connector: "none" as const } } }))
  return part
}
const numbers = (score: Score) => renderVerseNumbers(computeLayout(score, 794), score).flat()

describe("print finishing: header", () => {
  const score = { ...makeScore([makePart("s", "S", 1)]), tempo: { bpm: 72, label: "Intro" } }
  const lines = (oneLine: boolean, input: Score = score) =>
    renderHeader(withSettings(input, { keyTempoOneLine: oneLine }), computeLayout(input, 794)).filter((e) => ["hdr-key-meter", "hdr-tempo"].includes(String(e.key)))

  it("keeps two lines by default", () => {
    expect(lines(false).map((e) => content(e))).toEqual(["Do = C4/4", "♩ = 72Intro"])
  })
  it("puts key, meter, tempo and tempo text on one line, with and without the text", () => {
    expect(lines(true).map((e) => content(e))).toEqual(["Do = C4/4♩ = 72Intro"])
    expect(lines(true, { ...score, tempo: { bpm: 72, label: "" } }).map((e) => content(e))).toEqual(["Do = C4/4♩ = 72"])
  })
})

describe("print finishing: verse numbers", () => {
  it("prints none for one verse", () => {
    expect(numbers(makeScore([sung("s", 1)]))).toEqual([])
  })
  it("numbers each verse on its own baseline, left of the row", () => {
    const score = makeScore([sung("s", 4)])
    const row = flattenRows(computeLayout(score, 794))[0]
    const drawn = numbers(score)
    expect(drawn.map((e) => content(e))).toEqual(["1.", "2.", "3.", "4."])
    expect(drawn.map((e) => props(e).y)).toEqual([0, 1, 2, 3].map((v) => row.partLyricTops.s[v]))
    for (const element of drawn) {
      expect(props(element).x as number).toBeLessThan(row.contentX)
      expect(props(element).textAnchor).toBe("end")
    }
  })
  it("skips a verse with no text in the row", () => {
    const part = sung("s", 3)
    part.lyricLines[1] = { verseNumber: 2, syllables: {} }
    expect(numbers(makeScore([part])).map((e) => content(e))).toEqual(["1.", "3."])
  })
  it("numbers two parts separately", () => {
    expect(numbers(makeScore([sung("s", 2), sung("a", 2)]))).toHaveLength(4)
  })
})

describe("print finishing: text stays inside the right margin", () => {
  const idle = { mode: "select", cursorPosition: null, selectedAnnotationId: null, annotationBand: "part" } as const
  const part = sung("s", 1)
  const mark = (value: string, noteIndex: number): Score => ({
    ...makeScore([part]),
    annotations: [{ id: "a", type: "text", value, partId: "s", measureIndex: 0, noteId: part.measures[0].notes[noteIndex].id, endNoteId: null, italic: true }],
  })
  const textOf = (score: Score, keep: boolean) => {
    const plan = computeLayout(score, 794)
    const element = renderAnnotations(plan, withSettings(score, { stretchRows: keep }), idle).flat().find((e) => e.key === "ann-a")!
    return { plan, element }
  }
  const long = "a very long direction ".repeat(6)

  it("ends at the margin when it would pass it", () => {
    const { plan, element } = textOf(mark(long, 3), true)
    expect(props(element).textAnchor).toBe("end")
    expect(props(element).x).toBe(plan.canvasWidth - plan.marginsPx.right)
  })
  it("is left alone when it fits, or when rows aren't stretched", () => {
    expect(props(textOf(mark("unis.", 0), true).element).textAnchor).toBe("start")
    const off = textOf(mark(long, 3), false)
    expect(props(off.element).textAnchor).toBe("start")
    expect(props(off.element).x).toBeLessThan(off.plan.canvasWidth)
  })
})
