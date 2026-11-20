import { describe, it, expect } from "vitest"
import { copyAnnotations, pasteAnnotations, annotationIdsInRun } from "./annotation-clipboard"
import { makeTestPart, makeTestScore } from "../test-helpers"
import type { Score } from "../types"

function scoreWithMarks(): Score {
  const part = makeTestPart("p", "P", 2)
  const ids = part.measures[0].notes.map((n) => n.id)
  return makeTestScore([part], {
    annotations: [
      { id: "p", partId: "p", measureIndex: 0, noteId: ids[0], endNoteId: null, type: "dynamic", value: "p", italic: true },
      { id: "h", partId: "p", measureIndex: 0, noteId: ids[0], endNoteId: ids[1], type: "hairpin", value: "cresc", italic: false },
      { id: "mf", partId: "p", measureIndex: 0, noteId: ids[1], endNoteId: null, type: "dynamic", value: "mf", italic: true },
      { id: "far", partId: "p", measureIndex: 0, noteId: ids[3], endNoteId: null, type: "dynamic", value: "f", italic: true },
      { id: "sys", partId: null, measureIndex: 0, noteId: ids[0], endNoteId: null, type: "text", value: "rit.", italic: true },
    ],
  })
}

describe("annotation clipboard", () => {
  it("copies the band's marks over the run, by slot", () => {
    const score = scoreWithMarks()
    const ids = score.parts[0].measures[0].notes.map((n) => n.id).slice(0, 2)
    const clip = copyAnnotations(score, "p", ids, "part")
    expect(clip.slotCount).toBe(2)
    expect(clip.entries.map((e) => [e.value, e.slot, e.endSlot])).toEqual([["p", 0, null], ["cresc", 0, 1], ["mf", 1, null]])
    expect(annotationIdsInRun(score, "p", ids, "part")).toEqual(["p", "h", "mf"])
    expect(copyAnnotations(score, "p", ids, "system").entries.map((e) => e.value)).toEqual(["rit."])
  })

  it("pastes them slot by slot from the cursor, in the next measure", () => {
    const score = scoreWithMarks()
    const ids = score.parts[0].measures[0].notes.map((n) => n.id).slice(0, 2)
    const clip = copyAnnotations(score, "p", ids, "part")
    const { score: pasted, pastedIds } = pasteAnnotations(score, { partId: "p", measureIndex: 1, noteIndex: 0 }, clip)
    expect(pastedIds).toHaveLength(3)
    const bar1 = pasted.parts[0].measures[1].notes.map((n) => n.id)
    const added = pasted.annotations.filter((a) => pastedIds.includes(a.id))
    expect(added.find((a) => a.type === "hairpin")).toMatchObject({ noteId: bar1[0], endNoteId: bar1[1], measureIndex: 1, partId: "p" })
    expect(added.find((a) => a.value === "mf")?.noteId).toBe(bar1[1])
  })

  it("drops marks whose slots run past the part", () => {
    const score = scoreWithMarks()
    const ids = score.parts[0].measures[0].notes.map((n) => n.id).slice(0, 2)
    const clip = copyAnnotations(score, "p", ids, "part")
    const lastSlot = score.parts[0].measures[1].notes.length - 1
    const { pastedIds } = pasteAnnotations(score, { partId: "p", measureIndex: 1, noteIndex: lastSlot }, clip)
    expect(pastedIds).toHaveLength(1)   // only "p" on slot 0 fits
  })
})
