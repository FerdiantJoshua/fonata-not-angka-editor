import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { enterMode, commitLyricDraft, commitChordDraft, deselectAll, moveChordCursor } from "./modes"
import { CHORD_TICKS_PER_QUARTER } from "../accessors/ticks"
import { DEFAULT_DISPLAY_SETTINGS } from "../constants"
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
    chordTickOffset: null,
    chordDraft: "",
    chordSelectionAnchor: null,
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

describe("chord mode entry and exit", () => {
  const QUARTER = CHORD_TICKS_PER_QUARTER
  const twoParts = () => makeTestScore([makeTestPart("p1", "S", 4), makeTestPart("p2", "A", 4)])
  const chordState = (patch: Partial<EditorState> = {}) =>
    makeEditorState({ mode: "chord", cursorPosition: { partId: "p1", measureIndex: 2, noteIndex: 1 }, chordTickOffset: QUARTER, ...patch })

  it("enters on the tick where the note under the cursor starts, keeping the one cursor", () => {
    const cursorPosition = { partId: "p2", measureIndex: 2, noteIndex: 1 }
    const result = enterMode(twoParts(), makeEditorState({ cursorPosition }), "chord")
    expect(result.rejected).toBeUndefined()
    expect(result.editorStatePatch).toMatchObject({ mode: "chord", chordTickOffset: QUARTER, chordDraft: "", cursorPosition, activePart: "p2", chordSelectionAnchor: null })
  })

  it("with no cursor it starts at the first slot of the score", () => {
    const result = enterMode(twoParts(), makeEditorState({ cursorPosition: null }), "chord")
    expect(result.editorStatePatch).toMatchObject({ mode: "chord", chordTickOffset: 0, cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 } })
  })

  it("starts the draft from the chord already on the slot", () => {
    const score = { ...twoParts(), chords: [{ id: "c1", measureIndex: 0, tickOffset: 0, text: "Am" }] }
    expect(enterMode(score, makeEditorState(), "chord").editorStatePatch.chordDraft).toBe("Am")
  })

  it("a given start slot (a clicked chord) wins over the note cursor", () => {
    const result = enterMode(twoParts(), makeEditorState(), "chord", { measureIndex: 3, tickOffset: 2 * QUARTER })
    expect(result.editorStatePatch).toMatchObject({ chordTickOffset: 2 * QUARTER, cursorPosition: { partId: "p1", measureIndex: 3, noteIndex: 2 } })
  })

  it("is refused while chords are hidden: same score, empty patches", () => {
    const hidden = { ...twoParts(), displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showChords: false } }
    const result = enterMode(hidden, makeEditorState({ mode: "lyrics", lyricDraft: "la" }), "chord")
    expect(result).toEqual({ score: hidden, editorStatePatch: {}, uiStatePatch: {}, rejected: "chords-hidden" })
  })

  it.each(["select", "input", "annotation", "lyrics"] as const)("leaving to %s saves the draft first and clears the chord state", (target) => {
    const result = enterMode(twoParts(), chordState({ chordDraft: "Em" }), target)
    expect(result.score.chords).toEqual([{ id: expect.any(String), measureIndex: 2, tickOffset: QUARTER, text: "Em" }])
    expect(result.editorStatePatch).toMatchObject({ mode: target, chordDraft: "", chordTickOffset: null, chordSelectionAnchor: null })
    // cursorPosition is not moved on the way out of chord mode.
    if (target === "select") expect("cursorPosition" in result.editorStatePatch).toBe(false)
  })

  it("leaving with an unchanged draft keeps the score object (no undo entry)", () => {
    const score = { ...twoParts(), chords: [{ id: "c1", measureIndex: 2, tickOffset: QUARTER, text: "Em" }] }
    expect(enterMode(score, chordState({ chordDraft: "Em" }), "select").score).toBe(score)
    expect(commitChordDraft(score, chordState({ chordDraft: "Em" }))).toBe(score)
  })

  it("a click on the void saves the draft and returns to select mode", () => {
    const result = deselectAll(twoParts(), chordState({ chordDraft: "G" }))
    expect(result.score.chords.map((chord) => chord.text)).toEqual(["G"])
    expect(result.editorStatePatch).toMatchObject({ mode: "select", cursorPosition: null })
  })

  it("moveChordCursor saves the draft, then lands on the wanted slot in the wanted part", () => {
    const result = moveChordCursor(twoParts(), chordState({ chordDraft: "F" }), { measureIndex: 0, tickOffset: 3 * QUARTER }, "p2")
    expect(result.score.chords.map((chord) => chord.text)).toEqual(["F"])
    expect(result.editorStatePatch).toMatchObject({ chordTickOffset: 3 * QUARTER, chordDraft: "", activePart: "p2", cursorPosition: { partId: "p2", measureIndex: 0, noteIndex: 3 } })
  })
})
