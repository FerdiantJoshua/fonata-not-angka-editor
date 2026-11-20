import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "@/src/model/accessors"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import type { Annotation, ChordSymbol, Score } from "@/src/model"
import {
  computeLayout, flattenRows, chordSlotAt, chordTextX, rehearsalBoxHeight,
  CHORD_FONT_SCALE, CHORD_SLOT_GAP, type MeasureTextFn,
} from "./layout"
import { chordTextWidth } from "./chord-text"

const QUARTER = CHORD_TICKS_PER_QUARTER
const CANVAS_WIDTH = 794
const measureText: MeasureTextFn = (text, fontSize) => text.length * fontSize * 0.6
const chordFontSize = DEFAULT_DISPLAY_SETTINGS.fontSize * CHORD_FONT_SCALE

function chord(id: string, measureIndex: number, tickOffset: number, text: string): ChordSymbol {
  return { id, measureIndex, tickOffset, text }
}

function systemAnnotation(id: string, measureIndex: number, type: Annotation["type"], value: string): Annotation {
  return { id, partId: null, measureIndex, noteId: null, endNoteId: null, type, value, italic: false }
}

const rowsOf = (score: Score) => flattenRows(computeLayout(score, CANVAS_WIDTH, measureText))

describe("computeLayout — chord slots (Pass 1)", () => {
  it("an orphaned chord gets its own slot", () => {
    const part = makePart("s", "S", 1)
    const score = makeScore([part], { chords: [chord("c1", 0, QUARTER / 2, "F")] })
    const measure = rowsOf(score)[0].measures[0]
    expect(measure.tickSlots).toHaveLength(5)
    const slot = chordSlotAt(measure, QUARTER / 2)!
    expect(slot.tickOffset).toBe(60)
    expect(slot.x).toBeGreaterThan(measure.tickSlots[0].x)
    expect(slot.x).toBeLessThan(measure.tickSlots[2].x)
    expect(rowsOf({ ...score, chords: [] })[0].measures[0].tickSlots).toHaveLength(4)
  })

  it("a long chord widens its slot to its text plus the gap on both sides", () => {
    const part = makePart("s", "S", 1)
    const bare = rowsOf(makeScore([part]))[0].measures[0]
    const withChord = rowsOf(makeScore([part], { chords: [chord("c1", 0, 0, "F#m7b5")] }))[0].measures[0]
    const textWidth = chordTextWidth("F#m7b5", chordFontSize, measureText)
    expect(withChord.tickSlots[0].width).toBeGreaterThan(bare.tickSlots[0].width)
    expect(withChord.tickSlots[0].width).toBeGreaterThanOrEqual(textWidth + 2 * CHORD_SLOT_GAP)
    expect(withChord.tickSlots[1].width).toBe(bare.tickSlots[1].width)
  })

  it("the widening applies in every part (one shared slot grid)", () => {
    const soprano = makePart("s", "S", 1)
    const alto = makePart("a", "A", 1)
    const measure = rowsOf(makeScore([soprano, alto], { chords: [chord("c1", 0, 0, "F#m7b5")] }))[0].measures[0]
    const sopranoFirst = measure.noteLayouts[soprano.measures[0].notes[0].id]
    const altoFirst = measure.noteLayouts[alto.measures[0].notes[0].id]
    expect(altoFirst.slotWidth).toBe(sopranoFirst.slotWidth)
    expect(altoFirst.x).toBe(sopranoFirst.x)
  })

  it("two long chords on neighbouring slots never touch", () => {
    const part = makePart("s", "S", 1)
    const score = makeScore([part], { chords: [chord("c1", 0, 0, "Gmaj7#11/B"), chord("c2", 0, QUARTER, "C")] })
    const measure = rowsOf(score)[0].measures[0]
    const [first, second] = [measure.tickSlots[0], measure.tickSlots[1]]
    const fontSize = DEFAULT_DISPLAY_SETTINGS.fontSize
    const firstEnd = chordTextX(first.x + first.width / 2, fontSize) + chordTextWidth("Gmaj7#11/B", chordFontSize, measureText)
    const secondStart = chordTextX(second.x + second.width / 2, fontSize)
    expect(secondStart - firstEnd).toBeGreaterThanOrEqual(CHORD_SLOT_GAP - 0.001)
  })

  it("hidden chords change nothing", () => {
    const part = makePart("s", "S", 8)
    const chords = [chord("c1", 0, QUARTER / 2, "F#m7b5"), chord("c2", 5, 0, "Am")]
    const hidden = makeScore([part], { chords, displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showChords: false } })
    const none = makeScore([part], { displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showChords: false } })
    expect(computeLayout(hidden, CANVAS_WIDTH, measureText)).toEqual(computeLayout(none, CANVAS_WIDTH, measureText))
    expect(rowsOf(hidden).every((row) => row.chordBandTop === null)).toBe(true)
  })

  it("a chord at or past the content end is not laid out", () => {
    const part = makePart("s", "S", 1)
    const score = makeScore([part], { chords: [chord("c1", 0, 4 * QUARTER, "F")] })
    const row = rowsOf(score)[0]
    expect(row.measures[0].tickSlots).toHaveLength(4)
    expect(row.chordBandTop).toBeNull()
  })
})

describe("computeLayout — chord band (Pass 1)", () => {
  it("stacks rehearsal, key-change label, volta, system, part annotation, chord, notes, top down", () => {
    const part = makePart("s", "S", 4)
    const score = makeScore([part], {
      chords: [chord("c1", 0, 0, "C")],
      voltas: [{ id: "v1", startIndex: 0, endIndex: 0, text: "1." }],
      annotations: [
        systemAnnotation("r1", 0, "rehearsal", "A"),
        systemAnnotation("t1", 0, "text", "rit."),
        { id: "d1", partId: "s", measureIndex: 0, noteId: part.measures[0].notes[0].id, endNoteId: null, type: "dynamic", value: "mf", italic: false },
      ],
    })
    score.measureProperties[0] = { ...score.measureProperties[0], keyChange: { key: "D", tonicMode: "do" } }
    const row = rowsOf(score)[0]
    const fontSize = DEFAULT_DISPLAY_SETTINGS.fontSize

    expect(row.rehearsalBandTop).toBe(row.bandStackTop)
    expect(row.rehearsalBandTop! + rehearsalBoxHeight(fontSize)).toBeLessThanOrEqual(row.labelBandTop)
    expect(row.labelBandTop).toBeLessThan(row.voltaBandTop!)
    expect(row.voltaBandTop!).toBeLessThan(row.systemAnnotationTop!)
    expect(row.systemAnnotationTop!).toBeLessThan(row.partAnnotationTops["s"] - fontSize * 0.85)  // mf text top is below the system baseline
    expect(row.partAnnotationTops["s"]).toBeLessThanOrEqual(row.chordBandTop! - chordFontSize)    // chord text top is below the mf baseline
    expect(row.chordBandTop!).toBeLessThan(row.partBaselines["s"] - fontSize * 0.7)               // chord baseline above the numeral tops
    expect(row.chordCursorBaseline).toBe(row.chordBandTop)
  })

  it("the chord band belongs to the row's first shown part, which changes per row under hide-when-empty", () => {
    const soprano = { ...makePart("s", "S", 8), hideWhenEmpty: true }
    const alto = makePart("a", "A", 8)
    soprano.measures[0].notes[0] = { ...soprano.measures[0].notes[0], type: "note", degree: 1 }
    alto.measures[0].notes[0] = { ...alto.measures[0].notes[0], type: "note", degree: 3 }
    alto.measures[4].notes[0] = { ...alto.measures[4].notes[0], type: "note", degree: 3 }
    const score = makeScore([soprano, alto], { chords: [chord("c1", 0, 0, "C"), chord("c2", 4, 0, "F")] })
    const [rowA, rowB] = rowsOf(score)

    expect(rowA.partOrder).toEqual(["s", "a"])
    expect(rowA.chordBandTop!).toBeLessThan(rowA.partBaselines["s"])
    expect(rowB.partOrder).toEqual(["a"])
    expect(rowB.chordBandTop).not.toBeNull()
    expect(rowB.chordBandTop!).toBeGreaterThan(rowB.y)
    expect(rowB.chordBandTop!).toBeLessThan(rowB.partBaselines["a"])
  })

  it("a row without chords keeps its geometry", () => {
    const part = makePart("s", "S", 8)
    const [bareA, bareB] = rowsOf(makeScore([part]))
    const [rowA, rowB] = rowsOf(makeScore([part], { chords: [chord("c1", 5, 0, "Am")] }))

    expect(rowA.chordBandTop).toBeNull()
    expect(rowA.height).toBe(bareA.height)
    expect(rowA.partBaselines).toEqual(bareA.partBaselines)
    expect(rowB.chordBandTop).not.toBeNull()
    // The chord band shares height with the bar-number box, so a lone chord band may fit without growing the row.
    expect(rowB.height).toBeGreaterThanOrEqual(bareB.height)
  })

  it("a row with no chord band still exposes a cursor baseline above the notes, reserving nothing", () => {
    const part = makePart("s", "S", 4)
    const row = rowsOf(makeScore([part]))[0]
    expect(row.chordBandTop).toBeNull()
    expect(row.chordCursorBaseline).toBeLessThan(row.partBaselines["s"])
  })
})

describe("computeLayout — rehearsal band (Pass 1)", () => {
  it("the mark sits above a key change, without overlap", () => {
    const part = makePart("s", "S", 4)
    const score = makeScore([part], { annotations: [systemAnnotation("r1", 0, "rehearsal", "A")] })
    score.measureProperties[0] = { ...score.measureProperties[0], keyChange: { key: "D", tonicMode: "do" } }
    const row = rowsOf(score)[0]
    expect(row.rehearsalBandTop).not.toBeNull()
    expect(row.rehearsalBandTop! + rehearsalBoxHeight(DEFAULT_DISPLAY_SETTINGS.fontSize)).toBeLessThanOrEqual(row.labelBandTop)
  })

  it("rows without marks keep their geometry", () => {
    const part = makePart("s", "S", 8)
    const [bareA, bareB] = rowsOf(makeScore([part]))
    const [rowA, rowB] = rowsOf(makeScore([part], { annotations: [systemAnnotation("r1", 4, "rehearsal", "B")] }))
    expect(rowA.rehearsalBandTop).toBeNull()
    expect(rowA.height).toBe(bareA.height)
    expect(rowA.labelBandTop).toBe(rowA.bandStackTop)
    expect(rowB.rehearsalBandTop).not.toBeNull()
    expect(rowB.height).toBeGreaterThanOrEqual(bareB.height)
  })

  it("a mark alone reserves a rehearsal band and no system annotation band", () => {
    const part = makePart("s", "S", 4)
    const row = rowsOf(makeScore([part], { annotations: [systemAnnotation("r1", 0, "rehearsal", "A")] }))[0]
    expect(row.rehearsalBandTop).not.toBeNull()
    expect(row.systemAnnotationTop).toBeNull()
  })

  it("claims no horizontal space: measure widths are unchanged", () => {
    const part = makePart("s", "S", 4)
    const bare = rowsOf(makeScore([part]))[0]
    const marked = rowsOf(makeScore([part], { annotations: [systemAnnotation("r1", 1, "rehearsal", "Bri1")] }))[0]
    expect(marked.measures.map((measure) => measure.width)).toEqual(bare.measures.map((measure) => measure.width))
  })
})
