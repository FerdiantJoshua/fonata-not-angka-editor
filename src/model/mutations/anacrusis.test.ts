import { describe, it, expect } from "vitest"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { hasPickup } from "../accessors/access"
import { makeRest } from "../accessors/note-factory"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { computeLayout } from "@/src/renderer/layout"
import { setAnacrusis, resizeVoice1, setMeasurePartialLength } from "./anacrusis"
import { deleteMeasureAtCursor } from "./measure-ops"
import { collapseMeasures } from "./measure-ops"
import type { Score, Note, Duration, Annotation } from "../types"

const HALF_BAR = { numerator: 2, denominator: 4 }

function makeNote(duration: Duration = "quarter"): Note {
  return { ...makeRest(duration), id: makeId(), type: "note", degree: 1 }
}

function voice1Ticks(notes: Note[]): number {
  return notes.filter((n) => n.voice === 1).reduce((sum, n) => sum + noteTicks(n), 0)
}

function restScore(measureCount = 4, partCount = 1): Score {
  const parts = Array.from({ length: partCount }, (_, i) => makeTestPart(`p${i}`, `Part ${i}`, measureCount))
  return makeTestScore(parts)
}

function accepted(score: Score, length: typeof HALF_BAR | null): Score {
  const result = setAnacrusis(score, length)
  expect("rejected" in result).toBe(false)
  return result.score
}

function invalidCount(score: Score): number {
  return computeLayout(score, 1000).invalidMeasures.size
}

describe("resizeVoice1", () => {
  const quarterRests = () => Array.from({ length: 4 }, () => makeRest("quarter"))

  it("grows at the start", () => {
    const notes = quarterRests()
    const result = resizeVoice1(notes, 600, "start")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(voice1Ticks(result.notes)).toBe(600)
    expect(result.notes.slice(-4)).toEqual(notes)
  })

  it("grows at the end", () => {
    const notes = quarterRests()
    const result = resizeVoice1(notes, 600, "end")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(voice1Ticks(result.notes)).toBe(600)
    expect(result.notes.slice(0, 4)).toEqual(notes)
  })

  it("shrinks through whole rests and returns the dropped ids", () => {
    const notes = quarterRests()
    const result = resizeVoice1(notes, 240, "start")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(result.notes).toEqual(notes.slice(2))
    expect(result.droppedIds).toEqual([notes[0].id, notes[1].id])
  })

  it("shrinks from the end", () => {
    const notes = quarterRests()
    const result = resizeVoice1(notes, 240, "end")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(result.notes).toEqual(notes.slice(0, 2))
  })

  it("splits a straddling quarter rest into an eighth", () => {
    const notes = quarterRests()
    const result = resizeVoice1(notes, 480 - 60, "start")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(voice1Ticks(result.notes)).toBe(420)
    expect(result.notes[0].duration).toBe("eighth")
    expect(result.droppedIds).toEqual([notes[0].id])
  })

  it("rejects on a note, a dot and a tuplet member at the cut", () => {
    const note = [makeNote(), makeRest("quarter")]
    expect("rejected" in resizeVoice1(note, 120, "start")).toBe(true)

    const dot = [{ ...makeRest("eighth"), type: "dot" as const }, makeRest("quarter")]
    expect("rejected" in resizeVoice1(dot, 120, "start")).toBe(true)

    const tupletRest: Note = { ...makeRest("eighth"), tuplet: { position: "start", ratio: { actual: 3, normal: 2 } } }
    expect("rejected" in resizeVoice1([tupletRest, makeRest("quarter")], 120, "start")).toBe(true)
  })

  it("leaves non-voice-1 notes alone", () => {
    const voiceTwo = makeRest("quarter", 2)
    const notes = [voiceTwo, ...quarterRests()]
    const result = resizeVoice1(notes, 240, "start")
    if ("rejected" in result) throw new Error("unexpected reject")
    expect(result.notes).toContain(voiceTwo)
    expect(voice1Ticks(result.notes)).toBe(240)
  })
})

describe("setAnacrusis", () => {
  it("turns on in a new 4/4 score of rests", () => {
    const next = accepted(restScore(), HALF_BAR)
    for (const part of next.parts) {
      expect(voice1Ticks(part.measures[0].notes)).toBe(240)
      expect(voice1Ticks(part.measures[3].notes)).toBe(240)
      expect(voice1Ticks(part.measures[1].notes)).toBe(480)
    }
    expect(next.measureProperties[0].partialLength).toEqual(HALF_BAR)
    expect(next.measureProperties[3].partialLength).toEqual(HALF_BAR)
    expect(next.measureProperties).toHaveLength(4)
    expect(hasPickup(next)).toBe(true)
    expect(invalidCount(next)).toBe(0)
  })

  it("keeps the pickup notes at the end of bar 0", () => {
    const score = restScore()
    const [restA, restB, noteC, noteD] = [makeRest("quarter"), makeRest("quarter"), makeNote(), makeNote()]
    score.parts[0].measures[0].notes = [restA, restB, noteC, noteD]
    const next = accepted(score, HALF_BAR)
    expect(next.parts[0].measures[0].notes).toEqual([noteC, noteD])
  })

  it("changes length from the current state", () => {
    const pickup = accepted(restScore(), HALF_BAR)
    const shorter = accepted(pickup, { numerator: 1, denominator: 4 })
    expect(voice1Ticks(shorter.parts[0].measures[0].notes)).toBe(120)
    expect(voice1Ticks(shorter.parts[0].measures[3].notes)).toBe(360)
    expect(shorter.measureProperties[0].partialLength).toEqual({ numerator: 1, denominator: 4 })
    expect(shorter.measureProperties[3].partialLength).toEqual({ numerator: 3, denominator: 4 })
    expect(invalidCount(shorter)).toBe(0)
  })

  it("turns off by restoring full bars, with pickup notes on the last beats", () => {
    const score = restScore()
    const [noteA, noteB] = [makeNote(), makeNote()]
    score.parts[0].measures[0].notes = [makeRest("quarter"), makeRest("quarter"), noteA, noteB]
    const on = accepted(score, HALF_BAR)
    const off = accepted(on, null)
    const bar0 = off.parts[0].measures[0].notes
    expect(bar0).toHaveLength(4)
    expect(bar0.slice(0, 2).every((n) => n.type === "rest")).toBe(true)
    expect(bar0.slice(2)).toEqual([noteA, noteB])
    expect(off.measureProperties[0].partialLength).toBeNull()
    expect(off.measureProperties[3].partialLength).toBeNull()
    expect(voice1Ticks(off.parts[0].measures[3].notes)).toBe(480)
    expect(hasPickup(off)).toBe(false)
    expect(invalidCount(off)).toBe(0)
  })

  it("re-enabling after bar 0 was deleted does not trim the closing bar twice", () => {
    const on = accepted(restScore(), HALF_BAR)
    const cursor = { partId: "p0", measureIndex: 0, noteIndex: 0 }
    const withoutBar0 = deleteMeasureAtCursor(on, cursor).score
    expect(hasPickup(withoutBar0)).toBe(false)
    const lastIndex = withoutBar0.measureProperties.length - 1
    const closingBefore = withoutBar0.parts[0].measures[lastIndex].notes

    const again = accepted(withoutBar0, HALF_BAR)
    expect(again.parts[0].measures[lastIndex].notes).toEqual(closingBefore)
    expect(voice1Ticks(again.parts[0].measures[0].notes)).toBe(240)
    expect(invalidCount(again)).toBe(0)
  })

  it("is all-or-nothing across parts and names the part, bar and beats", () => {
    const score = restScore(4, 2)
    score.parts[1].measures[0].notes[0] = makeNote()
    const result = setAnacrusis(score, HALF_BAR)
    expect("rejected" in result && result.rejected).toBe("note-in-trimmed-region")
    expect(result.score).toBe(score)
    expect("detail" in result && result.detail).toContain("Part 1")
    expect("detail" in result && result.detail).toContain("the first bar, beats 1–2")
  })

  it("rejects a collapsed end bar", () => {
    const collapsed = collapseMeasures(restScore(6), 2, 4).score
    const result = setAnacrusis(collapsed, HALF_BAR)
    expect("rejected" in result && result.rejected).toBe("collapsed-end-bar")
    expect(result.score).toBe(collapsed)
  })

  it("rejects a single-bar score", () => {
    const score = restScore(1)
    const result = setAnacrusis(score, HALF_BAR)
    expect("rejected" in result && result.rejected).toBe("too-few-measures")
    expect(result.score).toBe(score)
  })

  it("rejects a length that is not strictly inside the bar", () => {
    const score = restScore()
    for (const length of [{ numerator: 4, denominator: 4 }, { numerator: 5, denominator: 4 }]) {
      const result = setAnacrusis(score, length)
      expect("rejected" in result && result.rejected).toBe("invalid-length")
    }
  })

  it("removes an annotation anchored to a dropped rest", () => {
    const score = restScore()
    const droppedRestId = score.parts[0].measures[0].notes[0].id
    const dynamic: Annotation = {
      id: "ann", type: "dynamic", partId: "p0", measureIndex: 0, noteId: droppedRestId, endNoteId: null, value: "p",
    } as Annotation
    const next = accepted({ ...score, annotations: [dynamic] }, HALF_BAR)
    expect(next.annotations).toEqual([])
  })

  it("is a single pure call that leaves the input untouched", () => {
    const score = restScore()
    const snapshot = JSON.stringify(score)
    accepted(score, HALF_BAR)
    expect(JSON.stringify(score)).toBe(snapshot)
  })
})

describe("deleting an end bar needs no repair", () => {
  const cursorAt = (measureIndex: number) => ({ partId: "p0", measureIndex, noteIndex: 0 })

  it("last bar first, then bar 0", () => {
    const on = accepted(restScore(5), HALF_BAR)
    const afterLast = deleteMeasureAtCursor(on, cursorAt(4)).score
    expect(invalidCount(afterLast)).toBe(0)
    expect(hasPickup(afterLast)).toBe(true)
    expect(afterLast.measureProperties[3].partialLength).toBeNull()

    const afterFirst = deleteMeasureAtCursor(afterLast, cursorAt(0)).score
    expect(invalidCount(afterFirst)).toBe(0)
    expect(hasPickup(afterFirst)).toBe(false)
  })

  it("bar 0 first, then the last bar", () => {
    const on = accepted(restScore(5), HALF_BAR)
    const afterFirst = deleteMeasureAtCursor(on, cursorAt(0)).score
    expect(invalidCount(afterFirst)).toBe(0)
    expect(hasPickup(afterFirst)).toBe(false)
    expect(afterFirst.measureProperties[afterFirst.measureProperties.length - 1].partialLength).toEqual(HALF_BAR)

    const afterLast = deleteMeasureAtCursor(afterFirst, cursorAt(3)).score
    expect(invalidCount(afterLast)).toBe(0)
    expect(hasPickup(afterLast)).toBe(false)
  })
})

describe("setMeasurePartialLength — resizes the bar so it stays valid", () => {
  const ONE_BEAT = { numerator: 1, denominator: 4 }
  function accept(score: Score, index: number, length: typeof ONE_BEAT | null): Score {
    const result = setMeasurePartialLength(score, index, length)
    expect("rejected" in result).toBe(false)
    return result.score
  }

  it("drops rests from the end of a non-first bar, then restores them on the way back", () => {
    const partial = accept(restScore(), 2, ONE_BEAT)
    expect(voice1Ticks(partial.parts[0].measures[2].notes)).toBe(120)
    expect(partial.measureProperties[2].partialLength).toEqual(ONE_BEAT)
    expect(invalidCount(partial)).toBe(0)

    const full = accept(partial, 2, null)
    expect(voice1Ticks(full.parts[0].measures[2].notes)).toBe(480)
    expect(invalidCount(full)).toBe(0)
  })

  it("works from the start for bar 0, keeping the notes at its end", () => {
    const score = restScore()
    const tail = makeNote()
    score.parts[0].measures[0].notes = [makeRest("quarter"), makeRest("quarter"), makeRest("quarter"), tail]
    const partial = accept(score, 0, ONE_BEAT)
    expect(partial.parts[0].measures[0].notes).toEqual([tail])
    const full = accept(partial, 0, null)
    expect(full.parts[0].measures[0].notes.slice(-1)).toEqual([tail])
    expect(invalidCount(full)).toBe(0)
  })

  it("rejects, changing nothing, when a note is in the way at the end of the bar", () => {
    const score = restScore()
    score.parts[0].measures[2].notes[3] = makeNote()
    const result = setMeasurePartialLength(score, 2, ONE_BEAT)
    expect("rejected" in result && result.rejected).toBe("note-in-trimmed-region")
    expect(result.score).toBe(score)
  })

  it("applies to every part", () => {
    const partial = accept(restScore(4, 2), 1, ONE_BEAT)
    expect(partial.parts.map((p) => voice1Ticks(p.measures[1].notes))).toEqual([120, 120])
  })
})
