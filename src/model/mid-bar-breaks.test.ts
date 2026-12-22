import { describe, it, expect } from "vitest"
import { makeTestPart as makePart, makeTestScore as makeScore } from "./test-helpers"
import { makeRest, resolveMidBarBreak, activeMidBarBreaks, eighthOffsetAfterNote, computeNoteTicks } from "./accessors"
import { addMidBarBreak, removeMidBarBreak, setMidBarBreakBarline, addPart, insertMeasureAfterCursor,
  deleteMeasureAtCursor, duplicateMeasure, collapseMeasures } from "./mutations"
import type { Duration, Note, Score } from "./types"

type TimeSig = { numerator: number; denominator: number }
const rests = (...durations: Duration[]) => durations.map((duration) => makeRest(duration))
const triplet = (): Note[] => (["start", "middle", "end"] as const).map((position) => ({
  ...makeRest("eighth"), tuplet: { position, ratio: { actual: 3, normal: 2 } },
}))

function scoreWith(bars: Note[][], timeSignature: TimeSig = { numerator: 4, denominator: 4 }): Score {
  const parts = bars.map((notes, index) => {
    const part = makePart(`p${index}`, index === 0 ? "S" : "B", 3, timeSignature)
    part.measures[1] = { notes }
    return part
  })
  return makeScore(parts, { timeSignature })
}
const quarters = () => rests("quarter", "quarter", "quarter", "quarter")
const held = (): Note[] => quarters().map((note) => ({ ...note, type: "note", degree: 5 }))
const reason = (score: Score, offset: number) => {
  const check = resolveMidBarBreak(score, 1, offset)
  return check.ok ? "ok" : check.reason
}

describe("resolveMidBarBreak", () => {
  it("allows a quarter boundary in 4/4 and an eighth boundary in 6/8 and 3/8", () => {
    expect(reason(scoreWith([quarters()]), 6)).toBe("ok")
    const sixEight = scoreWith([rests("eighth", "eighth", "eighth", "eighth", "eighth", "eighth")], { numerator: 6, denominator: 8 })
    expect(reason(sixEight, 5)).toBe("ok")
    const threeEight = scoreWith([rests("eighth", "eighth", "eighth")], { numerator: 3, denominator: 8 })
    expect(reason(threeEight, 1)).toBe("ok")
  })
  it("rejects the bar's edges", () => {
    expect(reason(scoreWith([quarters()]), 0)).toBe("at-bar-edge")
    expect(reason(scoreWith([quarters()]), 8)).toBe("at-bar-edge")
  })
  it("rejects a sixteenth boundary", () => {
    const score = scoreWith([rests("sixteenth", "sixteenth", "eighth", "quarter", "half")])
    expect(reason(score, 0.5)).toBe("not-on-eighth")
  })
  it("rejects a position inside a triplet, but allows one between two triplets", () => {
    const score = scoreWith([[...triplet(), ...triplet(), ...rests("quarter", "quarter")]])
    const second = score.parts[0].measures[1].notes[1].id
    expect(reason(score, eighthOffsetAfterNote(score, "p0", 1, second)!)).toBe("inside-tuplet")
    expect(reason(score, 2)).toBe("ok")
  })
  it("names the parts whose note or rest crosses the break, hidden parts included", () => {
    const eighths = () => rests("quarter", "eighth", "eighth", "quarter", "quarter")
    const score = scoreWith([eighths(), quarters()])
    score.parts[1].visible = false
    expect(resolveMidBarBreak(score, 1, 3)).toEqual({ ok: false, reason: "rest-crosses", partNames: ["B"] })
    expect(resolveMidBarBreak(scoreWith([eighths(), held()]), 1, 3)).toEqual({ ok: false, reason: "note-crosses", partNames: ["B"] })
  })
  it("works on a pickup bar", () => {
    const score = scoreWith([quarters()])
    score.parts[0].measures[0] = { notes: rests("quarter", "quarter") }
    expect(resolveMidBarBreak(score, 0, 2).ok).toBe(true)
  })
  it("rejects a collapsed block", () => {
    const score = collapseMeasures(scoreWith([quarters()]), 0, 2).score
    expect(reason(score, 4)).toBe("collapsed")
  })
})

describe("mid-bar break mutations", () => {
  it("adds with no barline, and keeps the barline when the kind switches", () => {
    let score = addMidBarBreak(scoreWith([quarters()]), 1, 6, "line").score
    expect(score.midBarBreaks).toEqual([{ measureIndex: 1, eighthOffset: 6, kind: "line", barline: "none" }])
    score = setMidBarBreakBarline(score, 1, "double").score
    score = addMidBarBreak(score, 1, 6, "page").score
    expect(score.midBarBreaks).toEqual([{ measureIndex: 1, eighthOffset: 6, kind: "page", barline: "double" }])
    expect(removeMidBarBreak(score, 1).score.midBarBreaks).toEqual([])
  })
  it("splits rests that are in the way", () => {
    const { score, rejected } = addMidBarBreak(scoreWith([rests("eighth", "eighth", "quarter", "quarter", "quarter"), quarters()]), 1, 1, "line")
    expect(rejected).toBeUndefined()
    expect(score.parts[1].measures[1].notes.map((note) => `${note.type} ${note.duration}`).slice(0, 3)).toEqual(["rest eighth", "rest eighth", "rest quarter"])
    expect(activeMidBarBreaks(score)).toHaveLength(1)
  })
  it("refuses to cut a held note, unless told to split it into a note and a dot", () => {
    const start = scoreWith([rests("eighth", "eighth", "quarter", "quarter", "quarter"), held()])
    start.parts[1].measures[1].notes[0].tied = true
    const refused = addMidBarBreak(start, 1, 1, "line")
    expect(refused).toEqual({ score: start, rejected: "note-crosses", partNames: ["B"] })
    const { score } = addMidBarBreak(start, 1, 1, "line", { splitHeldNotes: true })
    const [note, dot, next] = score.parts[1].measures[1].notes
    expect(note).toEqual({ ...start.parts[1].measures[1].notes[0], duration: "eighth" })
    expect([dot.type, dot.duration, next.duration]).toEqual(["dot", "eighth", "quarter"])
    expect(activeMidBarBreaks(score)).toHaveLength(1)
  })
  it("never cuts a tuplet, even when told to split notes", () => {
    const score = scoreWith([quarters(), [...triplet(), ...rests("quarter", "quarter", "quarter")]])
    const result = addMidBarBreak(score, 1, 1, "line", { splitHeldNotes: true })
    expect(result.rejected).toBe("inside-tuplet")
    expect(result.partNames).toEqual(["B"])
  })
  it("rejects a second break in the bar", () => {
    const score = addMidBarBreak(scoreWith([quarters()]), 1, 6, "line").score
    expect(addMidBarBreak(score, 1, 2, "line").rejected).toBe("already-has-break")
  })
  it("keeps a break stored but inactive when a note starts to cross it", () => {
    const score = addMidBarBreak(scoreWith([rests("eighth", "eighth", "quarter", "half")]), 1, 1, "line").score
    score.parts[0].measures[1] = { notes: quarters() }
    expect(score.midBarBreaks).toHaveLength(1)
    expect(activeMidBarBreaks(score)).toEqual([])
  })
})

describe("mid-bar breaks and bar edits", () => {
  const broken = () => addMidBarBreak(scoreWith([quarters()]), 1, 6, "line").score
  const cursor = (measureIndex: number) => ({ partId: "p0", measureIndex, noteIndex: 0 })

  it("shifts with inserted and deleted bars", () => {
    expect(insertMeasureAfterCursor(broken(), cursor(0)).score.midBarBreaks[0].measureIndex).toBe(2)
    expect(deleteMeasureAtCursor(broken(), cursor(0)).score.midBarBreaks[0].measureIndex).toBe(0)
    expect(deleteMeasureAtCursor(broken(), cursor(1)).score.midBarBreaks).toEqual([])
  })
  it("gives a duplicated bar no break", () => {
    const score = duplicateMeasure(broken(), 1).score
    expect(score.midBarBreaks.map((b) => b.measureIndex)).toEqual([1])
  })
  it("rejects collapsing a range that holds one", () => {
    expect(collapseMeasures(broken(), 0, 2).rejected).toBe("structural-event-in-range")
  })
  it("cuts a new part's rests at an off-beat break, so the break stays in effect", () => {
    const start = addMidBarBreak(scoreWith([rests("eighth", "eighth", "eighth", "eighth", "half")]), 1, 3, "line").score
    const { score, newPartId } = addPart(start)
    const notes = score.parts.find((part) => part.id === newPartId)!.measures[1].notes
    expect(notes.map((note) => computeNoteTicks(note, 120))).toEqual([120, 60, 60, 120, 120])
    expect(activeMidBarBreaks(score)).toHaveLength(1)
  })
})
