import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { enterMode, commitLyricDraft } from "./modes"
import type { EditorState } from "../../store/useEditorStore"

function makeEditorState(patch: Partial<EditorState> = {}): EditorState {
  return {
    mode: "select",
    cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
    selectionAnchor: null,
    selection: null,
    activeDuration: "quarter",
    activeOctaveShift: 0,
    activePart: null,
    activeLyricLine: 0,
    lyricDraft: "",
    selectedAnnotationId: null,
    annotationBand: "part",
    selectedSlurId: null,
    selectedMeasureIndex: null,
    selectedVoltaId: null,
    cursorVoiceLine: 1,
    ...patch,
  }
}

const makeScore = () => makeTestScore([makeTestPart("p1", "S", 1)])

describe("enterMode", () => {
  it("a pure mode switch returns the same score object", () => {
    const score = makeScore()
    for (const target of ["input", "annotation"] as const) {
      expect(enterMode(score, makeEditorState(), target).score).toBe(score)
    }
    expect(enterMode(score, makeEditorState({ mode: "input" }), "select").score).toBe(score)
  })

  it("input with no cursor starts at the first visible part", () => {
    const result = enterMode(makeScore(), makeEditorState({ cursorPosition: null }), "input")
    expect(result.editorStatePatch).toMatchObject({ mode: "input", cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 }, activePart: "p1" })
  })

  it("annotation entry opens the annotation panel", () => {
    const result = enterMode(makeScore(), makeEditorState(), "annotation")
    expect(result.editorStatePatch.mode).toBe("annotation")
    expect(result.uiStatePatch).toEqual({ panelMode: "annotation" })
  })

  it("leaving annotation returns the panel to score settings", () => {
    const result = enterMode(makeScore(), makeEditorState({ mode: "annotation" }), "select")
    expect(result.uiStatePatch).toEqual({ panelMode: "score" })
  })

  it("lyrics entry on an empty part creates verse 1", () => {
    const score = makeScore()
    const result = enterMode(score, makeEditorState(), "lyrics")
    expect(result.score).not.toBe(score)
    expect(result.score.parts[0].lyricLines).toHaveLength(1)
    expect(result.editorStatePatch).toMatchObject({ mode: "lyrics", activeLyricLine: 0, lyricDraft: "" })
  })

  it("leaving lyrics commits the typed draft", () => {
    const score = makeScore()
    const noteId = score.parts[0].measures[0].notes[0].id
    const withVerse = enterMode(score, makeEditorState(), "lyrics").score
    const result = enterMode(withVerse, makeEditorState({ mode: "lyrics", lyricDraft: "la" }), "select")
    expect(result.score.parts[0].lyricLines[0].syllables[noteId]).toEqual({ text: "la", connector: "none" })
    expect(result.editorStatePatch).toMatchObject({ mode: "select", lyricDraft: "" })
  })

  it("leaving lyrics with an unchanged draft leaves the score object alone", () => {
    const score = enterMode(makeScore(), makeEditorState(), "lyrics").score
    expect(enterMode(score, makeEditorState({ mode: "lyrics" }), "input").score).toBe(score)
  })

  it("re-entering the current input or lyrics mode is a no-op", () => {
    const score = makeScore()
    expect(enterMode(score, makeEditorState({ mode: "input" }), "input").editorStatePatch).toEqual({})
    expect(enterMode(score, makeEditorState({ mode: "lyrics" }), "lyrics").editorStatePatch).toEqual({})
  })
})

describe("commitLyricDraft", () => {
  it("returns the same score when the draft matches the stored syllable", () => {
    const score = makeScore()
    expect(commitLyricDraft(score, makeEditorState(), "preserve")).toBe(score)
  })
})
