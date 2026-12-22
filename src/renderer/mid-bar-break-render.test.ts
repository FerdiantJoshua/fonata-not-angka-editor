import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { makeRest } from "@/src/model/accessors"
import { addMidBarBreak, setMidBarBreakBarline } from "@/src/model/mutations"
import type { Duration, Note, Score } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"
import { renderBarlines } from "./barline-renderer"
import { renderKeyChangeLabels } from "./header-renderer"
import { renderNotes } from "./note-renderer"
import { renderOverlines } from "./overline-renderer"
import { renderSlurs } from "./slur-renderer"
import { renderVoltas } from "./volta-renderer"
import { renderLyrics } from "./lyric-renderer"
import { renderAnnotations } from "./annotation-renderer"
import { renderChords } from "./chord-renderer"
import { parseDataHit } from "./hit-testing"

type Props = Record<string, unknown>
const props = (element: ReactElement) => element.props as Props
const hits = (elements: ReactElement[]) => elements.map((e) => props(e)["data-hit"]).filter(Boolean) as string[]
const texts = (elements: ReactElement[]) => elements.filter((e) => e.type === "text").map((e) => [props(e).children].flat().join(""))

const note = (degree: number, duration: Duration = "quarter"): Note =>
  ({ ...makeRest(duration), type: "note", degree: degree as Note["degree"] })

// Bar 1 is `5 5 3 1_ 2_`; a break at 6 eighths puts the two eighths on the second row.
function broken(offset = 6): Score {
  const part = makePart("s", "S", 4)
  part.measures[1] = { notes: [note(5), note(5), note(3), note(1, "eighth"), note(2, "eighth")] }
  return addMidBarBreak(makeScore([part]), 1, offset, "line").score
}
const ids = (score: Score) => score.parts[0].measures[1].notes.map((n) => n.id)
const barlines = (score: Score) => {
  const plan = computeLayout(score, 794)
  return { plan, elements: renderBarlines(plan, score).flat() }
}
const verticalLinesAt = (elements: ReactElement[], x: number, y: number) =>
  elements.filter((e) => e.type === "line" && Math.abs((props(e).x1 as number) - x) <= 4 && props(e).y1 === y)

describe("mid-bar break: barlines and markers", () => {
  it("draws nothing at the head's right edge by default, and the chosen barline otherwise", () => {
    for (const [barline, count] of [["none", 0], ["normal", 1], ["double", 2]] as const) {
      const { plan, elements } = barlines(setMidBarBreakBarline(broken(), 1, barline).score)
      const row = flattenRows(plan)[0]
      const head = row.measures[1]
      expect(verticalLinesAt(elements, head.x + head.width, row.barlineTop)).toHaveLength(count)
    }
  })
  it("keeps the bar's own barline, repeat end and hit corridor on the tail only", () => {
    const score = broken()
    score.measureProperties[1] = { ...score.measureProperties[1], repeatEnd: true, repetitionCount: 3 }
    const { elements } = barlines(score)
    expect(hits(elements).filter((hit) => hit === "barline:1")).toHaveLength(1)
    expect(elements.filter((e) => e.type === "circle")).toHaveLength(2)
    expect(texts(elements)).toContain("3x")
  })
  it("keeps a repeat start on the head only", () => {
    const part = makePart("s", "S", 4)
    part.measures[1] = broken().parts[0].measures[1]
    let score = makeScore([part], { lineBreaks: [1] })
    score.measureProperties[1] = { ...score.measureProperties[1], repeatStart: true }
    score = addMidBarBreak(score, 1, 6, "line").score
    expect(barlines(score).elements.filter((e) => e.type === "circle")).toHaveLength(2)
  })
  it("numbers the row that starts mid-bar in brackets", () => {
    expect(texts(barlines(broken()).elements)).toEqual(expect.arrayContaining(["1", "(2)"]))
  })
  it("shows one screen-only marker, by kind, that parses back to the bar", () => {
    const line = barlines(broken()).elements.filter((e) => String(props(e)["data-hit"]).startsWith("midbarbreak"))
    expect(line.map((e) => [props(e).children, props(e).className])).toEqual([["¦↵", "screen-only"]])
    const page = barlines(addMidBarBreak(broken(), 1, 6, "page").score).elements
    expect(texts(page)).toContain("¦⤓")
    expect(parseDataHit("midbarbreak:1")).toEqual({ kind: "midBarBreak", measureIndex: 1 })
  })
  it("marks an ignored break in the warning colour at the bar's right edge", () => {
    const score = broken()
    score.parts[0].measures[1] = { notes: [note(1), note(2), note(3, "half" as Duration)] }
    score.midBarBreaks = [{ ...score.midBarBreaks[0], eighthOffset: 5 }]
    const { plan, elements } = barlines(score)
    const marker = elements.find((e) => props(e)["data-hit"] === "midbarbreak:1")!
    const measure = flattenRows(plan)[0].measures[1]
    expect(props(marker).fill).toBe("#f59e0b")
    expect(props(marker).x).toBe(measure.x + measure.width - 2)
  })
})

describe("mid-bar break: the other passes", () => {
  it("splits a tie and a slur between the two rows", () => {
    const score = broken()
    score.parts[0].measures[1].notes[2].tied = true
    score.parts[0].measures[1].notes[3].degree = 3
    const plan = computeLayout(score, 794)
    const ties = renderNotes(plan, score).elements.flat().filter((e) => String(e.key).includes("-tie"))
    expect(ties.map((e) => String(e.key).split("-tie")[1])).toEqual(["-start", "-end"])
    score.slurs = [{ id: "sl", partId: "s", startNoteId: ids(score)[2], endNoteId: ids(score)[3], direction: "above" }]
    const slurPaths = renderSlurs(computeLayout(score, 794), score).flat()
      .filter((e) => e.type === "path" && props(e).stroke !== "transparent")
    expect(slurPaths).toHaveLength(2)
  })
  it("draws each eighth's overline on its own row when the break splits a beat", () => {
    const part = makePart("s", "S", 2)
    part.measures[0] = { notes: [note(5), note(5), note(3), note(1, "eighth"), note(2, "eighth")] }
    const score = addMidBarBreak(makeScore([part]), 0, 7, "line").score
    const plan = computeLayout(score, 794)
    const lines = renderOverlines(renderNotes(plan, score).measureData, 1).elements.flat().filter((e) => e.type === "line")
    expect(new Set(lines.map((e) => props(e).y1)).size).toBe(2)
    expect(new Set(lines.map((e) => e.key)).size).toBe(lines.length)
  })
  it("draws a key change label once", () => {
    const score = broken()
    score.measureProperties[1] = { ...score.measureProperties[1], keyChange: { key: "F", tonicMode: "do" } }
    expect(renderKeyChangeLabels(computeLayout(score, 794), score).flat()).toHaveLength(1)
  })
  it("splits a volta across the two rows with one label", () => {
    const score = broken()
    score.voltas = [{ id: "v", startIndex: 1, endIndex: 1, text: "1." }]
    const elements = renderVoltas(computeLayout(score, 794), score).flat()
    expect(texts(elements)).toEqual(["1."])
    expect(new Set(elements.map((e) => e.key)).size).toBe(elements.length)
  })
  it("draws each syllable and the hyphen once per row it reaches", () => {
    const score = broken()
    score.parts[0].lyricLines = [{ verseNumber: 1, syllables: {
      [ids(score)[2]]: { text: "ba", connector: "hyphen" }, [ids(score)[3]]: { text: "ru", connector: "none" },
    } }]
    const elements = renderLyrics(computeLayout(score, 794), score,
      { mode: "select", cursorPosition: null, activeLyricLine: 0, lyricDraft: "", selection: null }).flat()
    expect(texts(elements).filter((text) => text === "ba" || text === "ru")).toEqual(["ba", "ru"])
  })
  it("draws Fine at the tail's right edge and a measure-anchored mark on the head", () => {
    const score = broken()
    const base = { partId: null, measureIndex: 1, noteId: null, endNoteId: null, italic: true }
    score.annotations = [{ ...base, id: "f", type: "navigation", value: "Fine" }, { ...base, id: "t", type: "text", value: "soft" }]
    const plan = computeLayout(score, 794)
    const elements = renderAnnotations(plan, score,
      { mode: "select", cursorPosition: null, selectedAnnotationId: null, annotationBand: "part" }).flat()
    const [head, tail] = [flattenRows(plan)[0].measures[1], flattenRows(plan)[1].measures[0]]
    const xOf = (text: string) => elements.filter((e) => e.type === "text" && props(e).children === text).map((e) => props(e).x)
    expect(xOf("Fine")).toEqual([tail.x + tail.width])
    expect(xOf("soft")).toEqual([head.x + head.tickSlots[0].x])
  })
  it("draws a chord once, on the piece that holds its position", () => {
    const score = broken()
    const chordTicksPerEighth = 27720 / 2
    score.chords = [{ id: "c", measureIndex: 1, tickOffset: 6 * chordTicksPerEighth, text: "G" }]
    const plan = computeLayout(score, 794)
    expect(renderChords(plan, score, { mode: "select", cursorPosition: null, chordTickOffset: null, chordDraft: "", chordSelectionAnchor: null }).flat()).toHaveLength(1)
    expect(flattenRows(plan).map((row) => row.chordBandTop !== null)).toEqual([false, true])
  })
})
