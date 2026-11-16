import { describe, it, expect, vi } from "vitest"
import { dispatchKeyDown, type KeyContext } from "./useKeyboardHandler"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import {
  moveCursor, moveToNextMeasure, moveToPrevMeasure, extendSelection, annotationCursorStep, nextShownMeasure,
} from "@/src/model/mutations"
import type { Score, PartShownLookup } from "@/src/model"
import type { EditorState, CursorPosition } from "@/src/store/useEditorStore"

// 3 parts (s, a, t) x 6 measures of 4 rests. Alto is hidden in measures 2-3 ("row 1").
const makeScore = (): Score => makeTestScore([makeTestPart("s", "S", 6), makeTestPart("a", "A", 6), makeTestPart("t", "T", 6)])
const altoHiddenInRow1: PartShownLookup = (partId, measureIndex) => !(partId === "a" && (measureIndex === 2 || measureIndex === 3))
const pos = (partId: string, measureIndex: number, noteIndex = 0): CursorPosition => ({ partId, measureIndex, noteIndex })

describe("nextShownMeasure", () => {
  it("walks forward and backward past hidden measures, null when none", () => {
    const score = makeScore()
    expect(nextShownMeasure(score, "a", 2, "forward", altoHiddenInRow1)).toBe(4)
    expect(nextShownMeasure(score, "a", 3, "backward", altoHiddenInRow1)).toBe(1)
    expect(nextShownMeasure(score, "a", 2, "forward", () => false)).toBeNull()
  })

  it("honors collapsed-group heads", () => {
    const score = makeScore()
    score.measureProperties[2] = { ...score.measureProperties[2], collapsed: true, collapseGroupSize: 2 }
    score.measureProperties[3] = { ...score.measureProperties[3], collapsed: true, collapseGroupSize: null }
    const lookup: PartShownLookup = (_partId, measureIndex) => measureIndex !== 0
    expect(nextShownMeasure(score, "s", 3, "backward", lookup)).toBe(2)
    expect(nextShownMeasure(score, "s", 0, "forward", lookup)).toBe(1)
  })
})

describe("moveCursor with a part-shown lookup", () => {
  const score = makeScore()

  it("Down skips a hidden part", () => {
    expect(moveCursor(score, pos("s", 2), "down", altoHiddenInRow1)).toEqual(pos("t", 2))
  })

  it("Up skips a hidden part", () => {
    expect(moveCursor(score, pos("t", 3), "up", altoHiddenInRow1)).toEqual(pos("s", 3))
  })

  it("stays put when no shown part exists in that direction", () => {
    const lookup: PartShownLookup = (partId, measureIndex) => !(partId !== "s" && measureIndex === 2)
    expect(moveCursor(score, pos("s", 2), "down", lookup)).toEqual(pos("s", 2))
  })

  it("Right jumps over a hidden row to its first shown note", () => {
    expect(moveCursor(score, pos("a", 1, 3), "right", altoHiddenInRow1)).toEqual(pos("a", 4, 0))
  })

  it("Left lands on the last shown note", () => {
    expect(moveCursor(score, pos("a", 4, 0), "left", altoHiddenInRow1)).toEqual(pos("a", 1, 3))
  })

  it("stays put when nothing shown lies ahead", () => {
    const lookup: PartShownLookup = (partId, measureIndex) => !(partId === "a" && measureIndex >= 2)
    expect(moveCursor(score, pos("a", 1, 3), "right", lookup)).toEqual(pos("a", 1, 3))
  })

  it("behaves exactly as before without a lookup", () => {
    expect(moveCursor(score, pos("a", 1, 3), "right")).toEqual(pos("a", 2, 0))
    expect(moveCursor(score, pos("s", 0), "down")).toEqual(pos("a", 0))
  })
})

describe("measure and selection primitives with a lookup", () => {
  const score = makeScore()

  it("Tab / Shift+Tab skip hidden measures", () => {
    expect(moveToNextMeasure(score, pos("a", 1), altoHiddenInRow1)).toEqual(pos("a", 4))
    expect(moveToPrevMeasure(score, pos("a", 4), altoHiddenInRow1)).toEqual(pos("a", 1))
  })

  it("annotation / lyrics slot stepping skips hidden measures", () => {
    expect(annotationCursorStep(score, pos("a", 1, 3), "next", altoHiddenInRow1)).toEqual(pos("a", 4, 0))
    expect(annotationCursorStep(score, pos("a", 4, 0), "prev", altoHiddenInRow1)).toEqual(pos("a", 1, 3))
  })

  it("selection extension skips the hidden row on the moving end but still covers it", () => {
    const alto = score.parts[1]
    const editorState = {
      cursorPosition: pos("a", 1, 3), selectionAnchor: pos("a", 1, 3), selection: null,
    } as unknown as EditorState
    const patch = extendSelection(score, editorState, "right", altoHiddenInRow1)
    expect(patch.cursorPosition).toEqual(pos("a", 4, 0))
    const hiddenIds = [...alto.measures[2].notes, ...alto.measures[3].notes].map((note) => note.id)
    for (const id of hiddenIds) expect(patch.selection).toContain(id)
  })
})

// -- Handler harness ---------------------------------------------------------

function makeEditorState(patch: Partial<EditorState> = {}): EditorState {
  return {
    mode: "select", cursorPosition: null, selectionAnchor: null, selection: null,
    activeDuration: "quarter", activeOctaveShift: 0, activePart: null, activeLyricLine: 0,
    lyricDraft: "", selectedAnnotationId: null, annotationBand: "part", selectedSlurId: null,
    selectedMeasureIndex: null, selectedVoltaId: null, cursorVoiceLine: 1,
    chordTickOffset: null,
    chordDraft: "",
    chordSelectionAnchor: null, ...patch,
  }
}

function press(
  state: { score: Score; editorState: EditorState },
  key: string,
  mods: { shiftKey?: boolean; ctrlKey?: boolean } = {},
  isPartShownAt: PartShownLookup | undefined = altoHiddenInRow1,
) {
  const e = { key, code: "", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, preventDefault: vi.fn(), ...mods } as unknown as KeyboardEvent
  const ctx: KeyContext = {
    e, score: state.score, editorState: state.editorState, isPartShownAt,
    setScore: (next) => { state.score = next },
    setEditorState: (patch) => { state.editorState = { ...state.editorState, ...patch } },
    setUiState: vi.fn(), undo: vi.fn(), redo: vi.fn(),
  }
  dispatchKeyDown(ctx)
}

describe("handler: annotation band and auto-advance", () => {
  it("annotation band navigation skips the hidden part", () => {
    const state = { score: makeScore(), editorState: makeEditorState({ mode: "annotation", annotationBand: "part", cursorPosition: pos("s", 2), activePart: "s" }) }
    press(state, "ArrowDown")
    expect(state.editorState.cursorPosition?.partId).toBe("t")
  })

  it("entering the last note of a row advances to the next row where the part is shown", () => {
    const state = { score: makeScore(), editorState: makeEditorState({ mode: "input", cursorPosition: pos("a", 1, 3), activePart: "a" }) }
    press(state, "5")
    expect(state.editorState.cursorPosition).toEqual(pos("a", 4, 0))
  })

  it("entering a note elsewhere in a shown row advances normally", () => {
    const state = { score: makeScore(), editorState: makeEditorState({ mode: "input", cursorPosition: pos("a", 1, 1), activePart: "a" }) }
    press(state, "5")
    expect(state.editorState.cursorPosition).toEqual(pos("a", 1, 2))
  })

  it("typing at a spot an edit just hid does not jump away (cursor kept)", () => {
    const state = { score: makeScore(), editorState: makeEditorState({ mode: "input", cursorPosition: pos("a", 2, 3), activePart: "a" }) }
    press(state, "5")
    expect(state.editorState.cursorPosition?.partId).toBe("a")
    // Stays inside the hidden row (m3), not skipped on to m4 — the lookup is stale for the part just edited.
    expect(state.editorState.cursorPosition?.measureIndex).toBe(3)
  })

  it("moving away from a hidden spot makes it unreachable again", () => {
    const state = { score: makeScore(), editorState: makeEditorState({ mode: "select", cursorPosition: pos("a", 2, 1), activePart: "a" }) }
    press(state, "ArrowUp")
    expect(state.editorState.cursorPosition).toEqual(pos("s", 2, 1))
    press(state, "ArrowDown")
    expect(state.editorState.cursorPosition?.partId).toBe("t")
  })
})

// -- Invariant: no navigation key ever lands on a hidden spot ----------------

describe("navigation invariant", () => {
  const navKeys: { key: string; mods?: { shiftKey?: boolean } }[] = [
    { key: "ArrowLeft" }, { key: "ArrowRight" }, { key: "ArrowUp" }, { key: "ArrowDown" },
    { key: "Tab" }, { key: "Tab", mods: { shiftKey: true } },
    { key: "ArrowLeft", mods: { shiftKey: true } }, { key: "ArrowRight", mods: { shiftKey: true } },
    { key: "ArrowUp", mods: { shiftKey: true } }, { key: "ArrowDown", mods: { shiftKey: true } },
  ]
  const modes: EditorState["mode"][] = ["select", "input", "annotation", "lyrics"]

  for (const mode of modes) {
    it(`never ends on a part hidden in its row, starting from shown spots (${mode} mode)`, () => {
      const score = makeScore()
      for (const part of score.parts) {
        for (let measureIndex = 0; measureIndex < 6; measureIndex++) {
          if (!altoHiddenInRow1(part.id, measureIndex)) continue
          for (const noteIndex of [0, 3]) {
            for (const { key, mods } of navKeys) {
              const state = {
                score: makeScore(),
                editorState: makeEditorState({ mode, cursorPosition: pos(part.id, measureIndex, noteIndex), activePart: part.id }),
              }
              press(state, key, mods)
              const end = state.editorState.cursorPosition
              if (end) {
                expect(
                  altoHiddenInRow1(end.partId, end.measureIndex),
                  `${mode} ${key} ${JSON.stringify(mods)} from ${part.id}${measureIndex}.${noteIndex} -> ${end.partId}${end.measureIndex}`,
                ).toBe(true)
              }
            }
          }
        }
      }
    })
  }
})
