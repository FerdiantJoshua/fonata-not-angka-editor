import { describe, it, expect } from "vitest"
import { addVolta, removeVolta, setVoltaText, setVoltaRange, resolveVoltaAction, applyVoltaAction } from "./voltas"
import { makeTestPart, makeTestScore } from "../test-helpers"
import type { EditorState } from "../../store/useEditorStore"

function makeScore() {
  return makeTestScore([makeTestPart("s", "S", 10)])
}

function makeEditorState(overrides: Partial<EditorState> = {}): EditorState {
  return {
    mode: "input",
    cursorPosition: null,
    selectionAnchor: null,
    selection: null,
    activeDuration: "quarter",
    activeOctaveShift: 0,
    activePart: "s",
    activeLyricLine: 0,
    lyricDraft: "",
    selectedAnnotationId: null,
    annotationBand: "system",
    selectedSlurId: null,
    selectedMeasureIndex: null,
    selectedVoltaId: null,
    cursorVoiceLine: 1,
    chordTickOffset: null,
    chordDraft: "",
    chordSelectionAnchor: null,
    ...overrides,
  }
}

describe("addVolta", () => {
  it("accepts a non-overlapping range", () => {
    const { score, rejected } = addVolta(makeScore(), 2, 3)
    expect(rejected).toBeUndefined()
    expect(score.voltas).toHaveLength(1)
    expect(score.voltas[0]).toMatchObject({ startIndex: 2, endIndex: 3, text: "1." })
  })

  it("rejects an inverted range", () => {
    const { score, rejected } = addVolta(makeScore(), 3, 2)
    expect(rejected).toBe("invalid-range")
    expect(score.voltas).toHaveLength(0)
  })

  it("rejects an overlapping range", () => {
    let score = makeScore()
    score = addVolta(score, 2, 4).score
    const result = addVolta(score, 3, 5)
    expect(result.rejected).toBe("overlap")
    expect(result.score.voltas).toHaveLength(1)
  })

  it("defaults text to the next ordinal after two voltas already exist", () => {
    let score = makeScore()
    score = addVolta(score, 0, 0).score
    score = addVolta(score, 1, 1).score
    const { score: next } = addVolta(score, 2, 2)
    expect(next.voltas[2].text).toBe("3.")
  })
})

describe("removeVolta / setVoltaText / setVoltaRange", () => {
  it("removes a volta by id", () => {
    let score = makeScore()
    const added = addVolta(score, 0, 1)
    score = added.score
    const { score: next } = removeVolta(score, added.voltaId!)
    expect(next.voltas).toHaveLength(0)
  })

  it("edits one volta's text without affecting others", () => {
    let score = makeScore()
    const v1 = addVolta(score, 0, 0)
    score = v1.score
    const v2 = addVolta(score, 1, 1)
    score = v2.score
    score = setVoltaText(score, v1.voltaId!, "1., 3.").score
    expect(score.voltas.find((v) => v.id === v1.voltaId)?.text).toBe("1., 3.")
    expect(score.voltas.find((v) => v.id === v2.voltaId)?.text).toBe("2.")
  })

  it("setVoltaRange rejects overlap with another volta but allows the volta's own range", () => {
    let score = makeScore()
    const v1 = addVolta(score, 0, 1)
    score = v1.score
    const v2 = addVolta(score, 2, 3)
    score = v2.score

    const overlapping = setVoltaRange(score, v1.voltaId!, 1, 2)
    expect(overlapping.rejected).toBe("overlap")

    const ok = setVoltaRange(score, v1.voltaId!, 0, 0)
    expect(ok.rejected).toBeUndefined()
    expect(ok.score.voltas.find((v) => v.id === v1.voltaId)?.endIndex).toBe(0)
  })
})

describe("resolveVoltaAction", () => {
  it("returns add over a two-measure note selection", () => {
    const score = makeScore()
    const noteId = score.parts[0].measures[2].notes[0].id
    const noteId2 = score.parts[0].measures[3].notes[0].id
    const state = makeEditorState({ selection: [noteId, noteId2], selectionAnchor: { partId: "s", measureIndex: 2, noteIndex: 0 } })
    const action = resolveVoltaAction(score, state)
    expect(action).toEqual({ kind: "add", startIndex: 2, endIndex: 3 })
  })

  it("falls back to the cursor's measure with no selection", () => {
    const score = makeScore()
    const state = makeEditorState({ cursorPosition: { partId: "s", measureIndex: 4, noteIndex: 0 } })
    const action = resolveVoltaAction(score, state)
    expect(action).toEqual({ kind: "add", startIndex: 4, endIndex: 4 })
  })

  it("returns remove when the cursor is inside an existing volta", () => {
    let score = makeScore()
    const v1 = addVolta(score, 3, 5)
    score = v1.score
    const state = makeEditorState({ cursorPosition: { partId: "s", measureIndex: 4, noteIndex: 0 } })
    const action = resolveVoltaAction(score, state)
    expect(action).toEqual({ kind: "remove", voltaId: v1.voltaId })
  })

  it("returns none with no cursor and no selection", () => {
    const score = makeScore()
    const action = resolveVoltaAction(score, makeEditorState())
    expect(action).toEqual({ kind: "none" })
  })
})

describe("applyVoltaAction — the shared toolbar-button/shortcut path", () => {
  it("produces an identical score whether invoked as if from the toolbar or the shortcut, given the same editor state", () => {
    const score = makeScore()
    const state = makeEditorState({ cursorPosition: { partId: "s", measureIndex: 4, noteIndex: 0 } })

    // Both "the toolbar button" and "the keyboard shortcut" are just this same call in
    // App.tsx and useKeyboardHandler.ts — asserting it's deterministic over (score, action)
    // (modulo the fresh id each add mints) is what makes them structurally unable to diverge.
    const resultA = applyVoltaAction(score, resolveVoltaAction(score, state))
    const resultB = applyVoltaAction(score, resolveVoltaAction(score, state))
    expect(resultA.kind).toBe("added")
    expect(resultB.kind).toBe("added")
    if (resultA.kind === "added" && resultB.kind === "added") {
      expect(resultA.score.voltas[0]).toMatchObject({ startIndex: 4, endIndex: 4, text: "1." })
      expect(resultB.score.voltas[0]).toMatchObject({ startIndex: 4, endIndex: 4, text: "1." })
    }
  })

  it("removes the volta the cursor is inside", () => {
    let score = makeScore()
    const v1 = addVolta(score, 3, 5)
    score = v1.score
    const state = makeEditorState({ cursorPosition: { partId: "s", measureIndex: 4, noteIndex: 0 } })
    const result = applyVoltaAction(score, resolveVoltaAction(score, state))
    expect(result.kind).toBe("removed")
    if (result.kind === "removed") expect(result.score.voltas).toEqual([])
  })

  it("surfaces a rejection when the resolved range overlaps an existing volta", () => {
    let score = makeScore()
    score = addVolta(score, 2, 4).score
    const noteId = score.parts[0].measures[3].notes[0].id
    const state = makeEditorState({ selection: [noteId], selectionAnchor: { partId: "s", measureIndex: 3, noteIndex: 0 } })
    const result = applyVoltaAction(score, resolveVoltaAction(score, state))
    expect(result).toEqual({ kind: "rejected", reason: "overlap" })
  })
})
