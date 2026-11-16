import { describe, it, expect, vi, beforeEach } from "vitest"
import { dispatchKeyDown, type KeyContext } from "./useKeyboardHandler"
import { makeTestPart as makePart, makeTestScore } from "@/src/model/test-helpers"
import { CHORD_TICKS_PER_QUARTER } from "@/src/model/accessors"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import type { ChordSymbol, Score } from "@/src/model"
import type { EditorState, UiState } from "@/src/store/useEditorStore"
import { getClipboard, setClipboard } from "@/src/model/clipboard"
import { toast } from "@/hooks/use-toast"

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }))

const QUARTER = CHORD_TICKS_PER_QUARTER
const beat = (number: number) => (number - 1) * QUARTER

function makeEditorState(patch: Partial<EditorState> = {}): EditorState {
  return {
    mode: "select",
    cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
    selectionAnchor: null,
    selection: null,
    activeDuration: "quarter",
    activeOctaveShift: 0,
    activePart: "p1",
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

type Mods = Partial<Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">>

// Runs keys against a live score / editorState, so a sequence sees its own earlier writes.
function session(initial: Score, patch: Partial<EditorState> = {}) {
  const state = { score: initial, editorState: makeEditorState(patch), uiState: {} as Partial<UiState> }
  const setScoreCalls: Score[] = []
  function press(key: string, mods: Mods = {}) {
    const e = { key, code: "", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, preventDefault: vi.fn(), ...mods } as unknown as KeyboardEvent
    const ctx: KeyContext = {
      e,
      score: state.score,
      editorState: state.editorState,
      setScore: (next) => { state.score = next; setScoreCalls.push(next) },
      setEditorState: (next) => { state.editorState = { ...state.editorState, ...next } },
      setUiState: (next) => { state.uiState = { ...state.uiState, ...next } },
      undo: vi.fn(),
      redo: vi.fn(),
    }
    dispatchKeyDown(ctx)
    return e
  }
  const type = (text: string) => { for (const char of text) press(char) }
  const enterChordMode = () => press("c", { ctrlKey: true, altKey: true, code: "KeyC" })
  const chordTexts = () => state.score.chords.map((chord) => `${chord.measureIndex}:${chord.tickOffset / QUARTER + 1}:${chord.text}`)
  return { state, press, type, enterChordMode, setScoreCalls, chordTexts }
}

const twoMeasures = (chords: ChordSymbol[] = []) => makeTestScore([makePart("p1", "S", 2)], { chords })
const chord = (id: string, measureIndex: number, beatNumber: number, text: string): ChordSymbol =>
  ({ id, measureIndex, tickOffset: beat(beatNumber), text })

beforeEach(() => vi.mocked(toast).mockClear())

describe("Ctrl+Alt+C — enter chord mode", () => {
  it("enters at the tick where the current note starts", () => {
    const { state, enterChordMode } = session(twoMeasures(), { cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 2 } })
    enterChordMode()
    expect(state.editorState).toMatchObject({ mode: "chord", chordTickOffset: beat(3), chordDraft: "", cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 2 } })
  })

  it("is refused with a toast while Show Chords is off: nothing changes", () => {
    const hidden = { ...twoMeasures(), displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, showChords: false } }
    const { state, enterChordMode, setScoreCalls } = session(hidden)
    enterChordMode()
    expect(state.editorState.mode).toBe("select")
    expect(state.editorState.chordTickOffset).toBeNull()
    expect(setScoreCalls).toHaveLength(0)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Chords are hidden" }))
  })

  it("from lyrics mode commits the lyric draft first", () => {
    const score = twoMeasures()
    score.parts[0].lyricLines = [{ verseNumber: 1, syllables: {} }]
    const noteId = score.parts[0].measures[0].notes[0].id
    const { state, enterChordMode } = session(score, { mode: "lyrics", lyricDraft: "la" })
    enterChordMode()
    expect(state.score.parts[0].lyricLines[0].syllables[noteId]?.text).toBe("la")
    expect(state.editorState.mode).toBe("chord")
  })
})

describe("chord mode — draft typing", () => {
  it("digits, - and _ go to the draft: no note, no tie, no move, no score write", () => {
    const { state, type, enterChordMode, setScoreCalls } = session(twoMeasures())
    enterChordMode()
    const notesBefore = state.score.parts[0].measures[0].notes
    type("Cm7-5_")
    expect(state.editorState.chordDraft).toBe("Cm7-5_")
    expect(state.editorState.chordTickOffset).toBe(0)
    expect(state.score.parts[0].measures[0].notes).toBe(notesBefore)
    expect(setScoreCalls).toHaveLength(0)
  })

  it("Backspace deletes the draft's last character", () => {
    const { state, type, press, enterChordMode } = session(twoMeasures())
    enterChordMode()
    type("Am")
    press("Backspace")
    expect(state.editorState.chordDraft).toBe("A")
  })

  it("landing on a slot with a chord starts the draft as its text", () => {
    const { state, press, enterChordMode } = session(twoMeasures([chord("c2", 0, 2, "G7")]))
    enterChordMode()
    press("ArrowRight")
    expect(state.editorState.chordDraft).toBe("G7")
  })
})

describe("chord mode — save and move", () => {
  it("Space saves and advances: C, Space, Am, Space", () => {
    const { state, type, press, enterChordMode, chordTexts, setScoreCalls } = session(twoMeasures())
    enterChordMode()
    type("C"); press(" ")
    type("Am"); press(" ")
    expect(chordTexts()).toEqual(["0:1:C", "0:2:Am"])
    expect(state.editorState.chordTickOffset).toBe(beat(3))
    expect(state.editorState.cursorPosition).toEqual({ partId: "p1", measureIndex: 0, noteIndex: 2 })
    expect(setScoreCalls).toHaveLength(2)   // one undo step per saved chord
  })

  it("an empty draft clears the slot's chord, then advances", () => {
    const { state, press, enterChordMode, chordTexts } = session(twoMeasures([chord("c1", 0, 1, "G")]))
    enterChordMode()
    press("Backspace")
    press(" ")
    expect(chordTexts()).toEqual([])
    expect(state.editorState.chordTickOffset).toBe(beat(2))
  })

  it("Space on the score's last slot saves and stays", () => {
    const { state, type, press, enterChordMode, chordTexts } = session(twoMeasures(), { cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 3 } })
    enterChordMode()
    type("F"); press(" ")
    expect(chordTexts()).toEqual(["1:4:F"])
    expect(state.editorState).toMatchObject({ chordTickOffset: beat(4), chordDraft: "F", cursorPosition: { measureIndex: 1 } })
  })

  it("→ saves the draft and crosses into the next measure; ← comes back", () => {
    const { state, type, press, enterChordMode, chordTexts } = session(twoMeasures(), { cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 3 } })
    enterChordMode()
    type("Dm"); press("ArrowRight")
    expect(chordTexts()).toEqual(["0:4:Dm"])
    expect(state.editorState).toMatchObject({ chordTickOffset: 0, cursorPosition: { measureIndex: 1, noteIndex: 0 } })
    press("ArrowLeft")
    expect(state.editorState).toMatchObject({ chordTickOffset: beat(4), chordDraft: "Dm", cursorPosition: { measureIndex: 0 } })
  })

  it("↑, ↓, Tab and Shift+Tab are consumed and change nothing", () => {
    const { state, press, enterChordMode, setScoreCalls } = session(twoMeasures())
    enterChordMode()
    const before = state.editorState
    for (const [key, mods] of [["ArrowUp", {}], ["ArrowDown", {}], ["Tab", {}], ["Tab", { shiftKey: true }]] as const) {
      const event = press(key, mods)
      expect(event.preventDefault).toHaveBeenCalled()
    }
    expect(state.editorState).toEqual(before)
    expect(setScoreCalls).toHaveLength(0)
  })

  it.each(["Escape", "Enter"])("%s saves the draft and returns to select mode on the same note", (key) => {
    const { state, type, press, enterChordMode, chordTexts } = session(twoMeasures(), { cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 2 } })
    enterChordMode()
    type("Dm"); press(key)
    expect(chordTexts()).toEqual(["1:3:Dm"])
    expect(state.editorState).toMatchObject({ mode: "select", chordDraft: "", chordTickOffset: null, cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 2 } })
  })
})

describe("chord mode — ranges", () => {
  const four = () => twoMeasures([chord("c1", 0, 1, "C"), chord("c2", 0, 2, "Am"), chord("c3", 0, 3, "F"), chord("c4", 0, 4, "G"), chord("c5", 1, 1, "C")])

  it("Shift+→ extends from a fixed anchor, Shift+← shrinks, a plain arrow collapses", () => {
    const { state, press, enterChordMode } = session(four())
    enterChordMode()
    press("ArrowRight", { shiftKey: true })
    press("ArrowRight", { shiftKey: true })
    expect(state.editorState.chordSelectionAnchor).toEqual({ measureIndex: 0, tickOffset: 0 })
    expect(state.editorState.chordTickOffset).toBe(beat(3))
    press("ArrowLeft", { shiftKey: true })
    expect(state.editorState.chordTickOffset).toBe(beat(2))
    expect(state.editorState.chordSelectionAnchor).toEqual({ measureIndex: 0, tickOffset: 0 })
    press("ArrowLeft", { shiftKey: true })
    expect(state.editorState.chordSelectionAnchor).toBeNull()   // back on the anchor: no range
    press("ArrowRight", { shiftKey: true })
    press("ArrowRight")
    expect(state.editorState.chordSelectionAnchor).toBeNull()
  })

  it("Delete clears every chord in the range in one undo step", () => {
    const { state, press, enterChordMode, chordTexts, setScoreCalls } = session(four())
    enterChordMode()
    for (let i = 0; i < 3; i++) press("ArrowRight", { shiftKey: true })
    press("Delete")
    expect(chordTexts()).toEqual(["1:1:C"])
    expect(setScoreCalls).toHaveLength(1)
    expect(state.editorState).toMatchObject({ chordSelectionAnchor: null, chordDraft: "" })
  })

  it("Delete with no range clears the chord at the cursor", () => {
    const { press, enterChordMode, chordTexts } = session(four())
    enterChordMode()
    press("ArrowRight")
    press("Delete")
    expect(chordTexts()).toEqual(["0:1:C", "0:3:F", "0:4:G", "1:1:C"])
  })
})

describe("chord mode — clipboard", () => {
  const progression = () => twoMeasures([chord("c1", 0, 1, "C"), chord("c3", 0, 3, "F"), chord("c4", 0, 4, "G")])

  it("Ctrl+C then Ctrl+V pastes the range slot for slot, as one undo step", () => {
    const { state, press, enterChordMode, chordTexts, setScoreCalls } = session(progression())
    enterChordMode()
    for (let i = 0; i < 3; i++) press("ArrowRight", { shiftKey: true })
    press("c", { ctrlKey: true })
    press("ArrowRight")                      // collapses the range, moves to measure 2 beat 1
    expect(state.editorState).toMatchObject({ chordTickOffset: 0, cursorPosition: { measureIndex: 1 } })
    setScoreCalls.length = 0
    press("v", { ctrlKey: true })
    expect(chordTexts()).toEqual(["0:1:C", "0:3:F", "0:4:G", "1:1:C", "1:3:F", "1:4:G"])
    expect(setScoreCalls).toHaveLength(1)
    expect(state.editorState.chordTickOffset).toBe(beat(4))
  })

  it("Ctrl+X copies, then clears the range in one undo step", () => {
    const { press, enterChordMode, chordTexts, setScoreCalls } = session(progression())
    enterChordMode()
    for (let i = 0; i < 2; i++) press("ArrowRight", { shiftKey: true })
    press("x", { ctrlKey: true })
    expect(chordTexts()).toEqual(["0:4:G"])
    expect(setScoreCalls).toHaveLength(1)
  })

  it("copying chords leaves a copied note run in place for select mode", () => {
    const base = progression()
    const noteRun = { schemaVersion: 1 as const, sourcePartId: "p1", notes: [{ ...base.parts[0].measures[0].notes[0], id: "copied", type: "note" as const, degree: 5 as const }], slurs: [], annotations: [], lyrics: [], tickLength: 120 }
    setClipboard(noteRun)
    const { state, press, enterChordMode } = session(base)
    enterChordMode()
    press("c", { ctrlKey: true })
    press("Escape")
    expect(getClipboard()).toBe(noteRun)
    press("v", { ctrlKey: true })            // select mode: pastes the notes copied earlier
    expect(state.score.parts[0].measures[0].notes[0]).toMatchObject({ type: "note", degree: 5 })
  })
})
