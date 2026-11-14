import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import { makeRest } from "@/src/model/accessors/note-factory"
import type { Note, Score, Syllable } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"
import { renderLyrics } from "./lyric-renderer"

const EDGE_GAP = 3
const toNote = (note: Note): Note => ({ ...note, type: "note", degree: 1 })

interface LineProps { x1: number; x2: number; y1: number; strokeLinecap: string; strokeDasharray: string }

// Soprano: quarter notes, 4 per measure, with lyrics. Alto: 8 eighths per measure (no lyrics),
// so its tick columns are finer than the soprano's.
function makeFixture(measureCount: number, measuresPerRow: number, syllables: Record<string, Syllable | undefined>[]) {
  const soprano = makeTestPart("s", "S", measureCount)
  soprano.measures = soprano.measures.map((measure) => ({ notes: measure.notes.map(toNote) }))
  const alto = makeTestPart("a", "A", measureCount)
  alto.measures = alto.measures.map(() => ({ notes: Array.from({ length: 8 }, () => toNote(makeRest("eighth"))) }))

  const sopranoNotes = soprano.measures.flatMap((measure) => measure.notes)
  const verse: Record<string, Syllable> = {}
  syllables.forEach((syllableByIndex) => {
    for (const [index, syllable] of Object.entries(syllableByIndex)) {
      if (syllable) verse[sopranoNotes[Number(index)].id] = syllable
    }
  })
  soprano.lyricLines = [{ verseNumber: 1, syllables: verse }]

  const score: Score = makeTestScore([soprano, alto], { measuresPerRow })
  const plan = computeLayout(score, 794)
  const noteLayoutOf = (noteId: string) => {
    for (const row of flattenRows(plan)) for (const measure of row.measures) if (measure.noteLayouts[noteId]) return { noteLayout: measure.noteLayouts[noteId], row }
    throw new Error(`no layout for ${noteId}`)
  }
  const editorState = { mode: "input" as const, cursorPosition: null, activeLyricLine: 0, lyricDraft: "", selection: null }
  const extendLines = (renderLyrics(plan, score, editorState).flat() as ReactElement[])
    .filter((element) => String(element.key).startsWith("lyrext-"))
    .map((element) => element.props as LineProps)
  return { sopranoNotes, noteLayoutOf, extendLines }
}

const SUNG: Syllable = { text: "Ha", connector: "extend" }
const EXTEND: Syllable = { text: "", connector: "extend" }
const NEXT_SUNG: Syllable = { text: "Lo", connector: "none" }

describe("melisma extend lines (Pass 10)", () => {
  it("one dotted line spans the full held duration, even over a part with finer notes", () => {
    // Bar 1: Ha _ _ _ ; bar 2 starts Lo.
    const { sopranoNotes, noteLayoutOf, extendLines } = makeFixture(2, 2, [{ 0: SUNG, 1: EXTEND, 2: EXTEND, 3: EXTEND, 4: NEXT_SUNG }])
    expect(extendLines).toHaveLength(1)
    const [line] = extendLines
    expect(line.strokeLinecap).toBe("round")
    expect(line.strokeDasharray).toMatch(/^0 \d/)
    expect(line.x1).toBeGreaterThan(noteLayoutOf(sopranoNotes[0].id).noteLayout.x)
    expect(line.x1).toBeLessThan(noteLayoutOf(sopranoNotes[1].id).noteLayout.slotX + 1e-6)
    // Ends just before the next sung syllable's note, past the 4th quarter's first tick column.
    const lastExtended = noteLayoutOf(sopranoNotes[3].id).noteLayout
    expect(line.x2).toBeCloseTo(noteLayoutOf(sopranoNotes[4].id).noteLayout.slotX - EDGE_GAP)
    expect(line.x2).toBeGreaterThan(lastExtended.slotX + lastExtended.slotWidth)
  })

  it("a run crossing a barline on the same row stays one line", () => {
    // Ha on bar 1 beat 4; extends bar 1... into bar 2 beats 1-2; Lo on bar 2 beat 3.
    const { sopranoNotes, noteLayoutOf, extendLines } = makeFixture(2, 2, [{ 3: SUNG, 4: EXTEND, 5: EXTEND, 6: NEXT_SUNG }])
    expect(extendLines).toHaveLength(1)
    expect(extendLines[0].x2).toBeCloseTo(noteLayoutOf(sopranoNotes[6].id).noteLayout.slotX - EDGE_GAP)
  })

  it("a run crossing a row break splits into one line per row", () => {
    // One measure per row: Ha on bar 1 beat 3; extends to bar 2 beat 2; Lo on bar 2 beat 3.
    const { sopranoNotes, noteLayoutOf, extendLines } = makeFixture(2, 1, [{ 2: SUNG, 3: EXTEND, 4: EXTEND, 5: EXTEND, 6: NEXT_SUNG }])
    expect(extendLines).toHaveLength(2)
    const [firstRowLine, secondRowLine] = extendLines
    const { row: firstRow } = noteLayoutOf(sopranoNotes[3].id)
    const lastMeasure = firstRow.measures[firstRow.measures.length - 1]
    expect(firstRowLine.x2).toBeCloseTo(lastMeasure.x + lastMeasure.width)
    expect(secondRowLine.x1).toBeCloseTo(noteLayoutOf(sopranoNotes[4].id).noteLayout.slotX)
    expect(secondRowLine.x2).toBeCloseTo(noteLayoutOf(sopranoNotes[6].id).noteLayout.slotX - EDGE_GAP)
    expect(secondRowLine.y1).toBeGreaterThan(firstRowLine.y1)
  })

  it("an orphaned extend (no sung syllable before it) draws nothing", () => {
    const { extendLines } = makeFixture(1, 1, [{ 1: EXTEND, 2: EXTEND }])
    expect(extendLines).toHaveLength(0)
  })
})
