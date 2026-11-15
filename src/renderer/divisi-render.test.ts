import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import type { Score, Note } from "@/src/model/types"
import { computeLayout, flattenRows } from "./layout"
import { renderNotes } from "./note-renderer"
import { renderOverlines } from "./overline-renderer"
import { renderArticulations } from "./articulation-renderer"
import { renderSlurs } from "./slur-renderer"
import { renderCursor } from "./cursor-renderer"

type Props = Record<string, unknown>
const propsOf = (element: ReactElement) => element.props as Props

// First measure of one part: notes[0..3] are pitched quarters; `edit` customises each by index.
function buildScore(edit: (note: Note, index: number) => Partial<Note>, durations?: Note["duration"]): Score {
  const part = makeTestPart("s", "S", 1)
  part.measures[0].notes = part.measures[0].notes.map((rest, i) => ({
    ...rest,
    type: "note" as const,
    degree: 1 as const,
    octave: 0,
    ...(durations ? { duration: durations } : {}),
    ...edit(rest, i),
  }))
  return makeTestScore([part])
}

const pitch = (degree: 1 | 2 | 3 | 4 | 5 | 6 | 7, octave = 0, accidental: "sharp" | "flat" | "natural" | null = null) => ({ degree, octave, accidental })

function layoutFor(score: Score, noteIndex: number) {
  const plan = computeLayout(score, 794)
  const noteId = score.parts[0].measures[0].notes[noteIndex].id
  const noteLayout = flattenRows(plan).flatMap((row) => row.measures).map((m) => m.noteLayouts[noteId]).find(Boolean)!
  return { plan, noteLayout, noteId }
}

describe("Pass 2 — divisi numerals, dots, accidentals", () => {
  it("draws two numerals at the two line baselines for a 2-line note", () => {
    const score = buildScore((_, i) => (i === 0 ? { divisi: [pitch(3)] } : {}))
    const { plan, noteLayout, noteId } = layoutFor(score, 0)
    const elements = renderNotes(plan, score).elements.flat()
    const numerals = elements.filter((el) => String(el.key).startsWith(`${noteId}-num`))
    expect(numerals.map((el) => propsOf(el).y)).toEqual(noteLayout.lineYs)
    expect(numerals.map((el) => propsOf(el).children)).toEqual(["1", "3"])
  })

  it("draws octave dots and the accidental per line", () => {
    const score = buildScore((_, i) => (i === 0 ? { divisi: [pitch(3, -1, "flat")] } : {}))
    const { plan, noteId } = layoutFor(score, 0)
    const elements = renderNotes(plan, score).elements.flat()
    const dots = elements.filter((el) => String(el.key).startsWith(`${noteId}-oct`))
    expect(dots).toHaveLength(1)                       // only line 2 has an octave
    expect(String(dots[0].key)).toContain("-L2")
    const accidentals = elements.filter((el) => String(el.key).startsWith(`${noteId}-acc`))
    expect(accidentals).toHaveLength(1)                // only line 2 has an accidental
  })

  it("an unsplit note renders exactly the keys it always did", () => {
    const score = buildScore((_, i) => (i === 0 ? { octave: 1, accidental: "sharp" as const } : {}))
    const { plan, noteId } = layoutFor(score, 0)
    const keys = renderNotes(plan, score).elements.flat().map((el) => String(el.key)).filter((key) => key.startsWith(noteId))
    expect(keys).toEqual([`${noteId}-num`, `${noteId}-acc`, `${noteId}-oct-0`])
  })
})

describe("Pass 3/4 — overlines and articulations follow the top line", () => {
  it("a split eighth gets one overline, above its top numeral", () => {
    const score = buildScore((_, i) => (i === 0 ? { divisi: [pitch(3)] } : {}), "eighth")
    const { plan, noteLayout } = layoutFor(score, 0)
    const { measureData } = renderNotes(plan, score)
    const lines = renderOverlines(measureData, plan.pages.length).elements.flat().filter((el) => el.type === "line")
    const firstGroupLines = lines.filter((el) => String(el.key).includes("-g0-l1-"))
    expect(firstGroupLines).toHaveLength(1)
    expect(propsOf(firstGroupLines[0]).y1 as number).toBeLessThan(noteLayout.lineYs[0])
  })

  it("a beamed unsplit + split pair shares one straight overline at the split note's height", () => {
    const score = buildScore((_, i) => (i === 1 ? { divisi: [pitch(3)] } : {}), "eighth")
    const { plan } = layoutFor(score, 1)
    const { measureData } = renderNotes(plan, score)
    const lines = renderOverlines(measureData, plan.pages.length).elements.flat().filter((el) => el.type === "line")
    const group = lines.filter((el) => String(el.key).includes("-g0-l1-"))
    expect(group).toHaveLength(1)
    const splitTopY = layoutFor(score, 1).noteLayout.topY
    expect(propsOf(group[0]).y1 as number).toBeLessThan(splitTopY)
    expect(propsOf(group[0]).y1).toBe(propsOf(group[0]).y2)
  })

  it("an accent sits above the top line", () => {
    const score = buildScore((_, i) => (i === 0 ? { divisi: [pitch(3)], articulations: ["accent" as const] } : {}))
    const { plan, noteLayout } = layoutFor(score, 0)
    const { measureData } = renderNotes(plan, score)
    const anchors = renderOverlines(measureData, plan.pages.length).articulationAnchors
    const accent = renderArticulations(plan, score, anchors).flat().find((el) => String(el.key).endsWith("-art-accent"))!
    expect(propsOf(accent).y as number).toBeLessThan(noteLayout.lineYs[0])
  })
})

describe("Pass 8 — below slur on a split note", () => {
  function slurScore(direction: "above" | "below", split: boolean): Score {
    const base = buildScore((_, i) => (i === 1 && split ? { divisi: [pitch(3, -1)] } : {}))
    const notes = base.parts[0].measures[0].notes
    return { ...base, slurs: [{ id: "sl", partId: "s", startNoteId: notes[0].id, endNoteId: notes[2].id, direction }] }
  }
  const arcY = (score: Score) => {
    const plan = computeLayout(score, 794)
    const path = renderSlurs(plan, score).flat().find((el) => el.key === "slur-sl")!
    return Number(String(propsOf(path).d).match(/-?\d+(\.\d+)?/g)![1])
  }

  it("anchors below the bottom numeral and its dots", () => {
    const score = slurScore("below", true)
    const { noteLayout } = layoutFor(score, 1)
    expect(arcY(score)).toBeGreaterThan(noteLayout.bottomY)
  })

  it("an above slur is unchanged by a split under it", () => {
    // The split note's own topY moves the anchor up with it; line count below doesn't matter.
    const withSplit = arcY(slurScore("above", true))
    const { noteLayout } = layoutFor(slurScore("above", true), 1)
    expect(withSplit).toBeLessThan(noteLayout.topY)
  })
})

describe("Pass 7 — cursor on a voice line", () => {
  const cursorAt = (score: Score, voiceLine: 1 | 2 | 3, noteIndex = 0, selection: string[] | null = null) => {
    const plan = computeLayout(score, 794)
    const rect = renderCursor(plan, score, {
      mode: "select",
      cursorPosition: { partId: "s", measureIndex: 0, noteIndex },
      selection,
      activePart: null,
      cursorVoiceLine: voiceLine,
    }).flat().find((el) => el.key === "cursor")!
    const { y, height } = propsOf(rect) as { y: number; height: number }
    return { top: y, bottom: y + height }
  }
  const twoLine = () => buildScore((_, i) => (i === 0 ? { divisi: [pitch(3)] } : {}))

  it("line 1 marks the top numeral only; line 2 marks the lower numeral", () => {
    const score = twoLine()
    const { noteLayout } = layoutFor(score, 0)
    const line1 = cursorAt(score, 1)
    const line2 = cursorAt(score, 2)
    expect(line1.bottom).toBeGreaterThan(noteLayout.lineYs[0])
    expect(line1.bottom).toBeLessThan(noteLayout.lineYs[1])
    expect(line2.bottom).toBeGreaterThan(noteLayout.lineYs[1])
    expect(line2.top).toBeGreaterThan(line1.top)
  })

  it("an empty line 2 on an unsplit note is drawn one step under it", () => {
    const score = buildScore(() => ({}))
    const { noteLayout } = layoutFor(score, 0)
    const empty = cursorAt(score, 2)
    expect(empty.bottom).toBeGreaterThan(noteLayout.y + noteLayout.linePitch)
  })

  it("an unsplit note's line-1 cursor is the full topY..y rect, as before", () => {
    const score = buildScore(() => ({}))
    const { noteLayout } = layoutFor(score, 0)
    const cursor = cursorAt(score, 1)
    expect(cursor.top).toBe(noteLayout.topY)
  })

  it("the range highlight covers the whole stack", () => {
    const score = buildScore((_, i) => (i === 1 ? { divisi: [pitch(3), pitch(5)] } : {}))
    const notes = score.parts[0].measures[0].notes
    const plan = computeLayout(score, 794)
    const { noteLayout } = layoutFor(score, 1)
    const highlight = renderCursor(plan, score, {
      mode: "select",
      cursorPosition: { partId: "s", measureIndex: 0, noteIndex: 0 },
      selection: [notes[0].id, notes[1].id],
      activePart: null,
      cursorVoiceLine: 1,
    }).flat().find((el) => el.key === `sel-${notes[1].id}`)!
    const { y, height } = propsOf(highlight) as { y: number; height: number }
    expect(y).toBe(noteLayout.topY)
    expect(y + height).toBeGreaterThan(noteLayout.bottomY)
  })
})
