import { describe, it, expect, vi } from "vitest"
import { dispatchKeyDown, handleGlobalKey, handleWindowKeyDown, normalizeMacModifiers, describeClipboardCopy, type KeyContext } from "./useKeyboardHandler"
import { makeTestPart as makePart, makeTestScore } from "@/src/model/test-helpers"
import type { Score, Part } from "@/src/model"
import type { EditorState } from "@/src/store/useEditorStore"
import { getClipboard, setClipboard } from "@/src/model/clipboard"

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeScore(parts: Part[] = [makePart("p1", "S", 2)]): Score {
  return makeTestScore(parts)
}

function makeEditorState(patch: Partial<EditorState> = {}): EditorState {
  return {
    mode: "select",
    cursorPosition: null,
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

function makeKey(key: string, mods: Partial<Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">> = {}): KeyboardEvent {
  return {
    key,
    code: "",
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    target: null,
    preventDefault: vi.fn(),
    ...mods,
  } as unknown as KeyboardEvent
}

function makeContext(overrides: Partial<KeyContext> & { e: KeyboardEvent }): KeyContext {
  return {
    score: makeScore(),
    editorState: makeEditorState(),
    setScore: vi.fn(),
    setEditorState: vi.fn(),
    setUiState: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    ...overrides,
  }
}

// ── Global keys ──────────────────────────────────────────────────────────────

describe("handleGlobalKey", () => {
  it("Ctrl+Z triggers undo and consumes the key", () => {
    const ctx = makeContext({ e: makeKey("z", { ctrlKey: true }) })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(ctx.undo).toHaveBeenCalledOnce()
    expect(ctx.e.preventDefault).toHaveBeenCalled()
  })

  it("Ctrl+Y triggers redo", () => {
    const ctx = makeContext({ e: makeKey("y", { ctrlKey: true }) })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(ctx.redo).toHaveBeenCalledOnce()
  })

  it("plain letter is not consumed", () => {
    const ctx = makeContext({ e: makeKey("a") })
    expect(handleGlobalKey(ctx)).toBe(false)
  })

  it("Ctrl+K opens the key-change dialog, not the time-signature dialog", () => {
    const ctx = makeContext({
      e: makeKey("k", { ctrlKey: true, code: "KeyK" }),
      editorState: makeEditorState({ cursorPosition: { partId: "p1", measureIndex: 2, noteIndex: 0 } }),
    })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(ctx.setUiState).toHaveBeenCalledWith({ keyChangeDialogOpen: true, keyChangeMeasureIndex: 2 })
  })

  it("Ctrl+Shift+K opens the time-signature dialog at the cursor measure", () => {
    const ctx = makeContext({
      e: makeKey("k", { ctrlKey: true, shiftKey: true, code: "KeyK" }),
      editorState: makeEditorState({ cursorPosition: { partId: "p1", measureIndex: 3, noteIndex: 0 } }),
    })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(ctx.setUiState).toHaveBeenCalledWith({ timeSignatureDialogOpen: true, timeSignatureMeasureIndex: 3 })
  })

  it("Ctrl+Alt+K enters annotation mode, not either dialog", () => {
    const ctx = makeContext({
      e: makeKey("k", { ctrlKey: true, altKey: true, code: "KeyK" }),
      editorState: makeEditorState({ cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 } }),
    })
    expect(handleGlobalKey(ctx)).toBe(true)
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.mode).toBe("annotation")
    expect(ctx.setUiState).toHaveBeenCalledWith({ panelMode: "annotation" })
  })

  it("Ctrl+S fires onSaveFile and prevents the browser's save-page default", () => {
    const onSaveFile = vi.fn()
    const ctx = makeContext({ e: makeKey("s", { ctrlKey: true }), onSaveFile })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(onSaveFile).toHaveBeenCalledOnce()
    expect(ctx.e.preventDefault).toHaveBeenCalled()
  })

  it("Ctrl+O fires onOpenFile and prevents the browser's open default", () => {
    const onOpenFile = vi.fn()
    const ctx = makeContext({ e: makeKey("o", { ctrlKey: true }), onOpenFile })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(onOpenFile).toHaveBeenCalledOnce()
    expect(ctx.e.preventDefault).toHaveBeenCalled()
  })

  it("Ctrl+Shift+S still toggles the slur, not Save", () => {
    const onSaveFile = vi.fn()
    const ctx = makeContext({
      e: makeKey("S", { ctrlKey: true, shiftKey: true }),
      onSaveFile,
      editorState: makeEditorState({ selection: ["n1", "n2"], selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 } }),
    })
    handleGlobalKey(ctx)
    expect(onSaveFile).not.toHaveBeenCalled()
  })
})

// ── Note entry mode ──────────────────────────────────────────────────────────

describe("note entry mode", () => {
  it("pitch key '1' in input mode writes a degree-1 note at the cursor", () => {
    const ctx = makeContext({
      e: makeKey("1"),
      editorState: makeEditorState({
        mode: "input",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const firstNote = newScore.parts[0].measures[0].notes[0]
    expect(firstNote.type).toBe("note")
    expect(firstNote.degree).toBe(1)
    expect(firstNote.duration).toBe("quarter")
  })

  it("pitch key in select mode keeps the note's own id (lyrics/annotations/slurs stay attached)", () => {
    const score = makeScore()
    const originalId = score.parts[0].measures[0].notes[0].id
    const ctx = makeContext({
      e: makeKey("5"),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.parts[0].measures[0].notes[0].id).toBe(originalId)
  })

  it("0 in select mode keeps the note's own id too", () => {
    const score = makeScore()
    const originalId = score.parts[0].measures[0].notes[0].id
    const ctx = makeContext({
      e: makeKey("0"),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.parts[0].measures[0].notes[0].id).toBe(originalId)
  })

  it("pitch key in select mode replaces the cursor note in place and does not move the cursor", () => {
    const ctx = makeContext({
      e: makeKey("5"),
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledTimes(1)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const replaced = newScore.parts[0].measures[0].notes[0]
    expect(replaced.type).toBe("note")
    expect(replaced.degree).toBe(5)
    expect(replaced.duration).toBe("quarter")
    // Cursor stays put — select mode edits in place, it never advances.
    expect(ctx.setEditorState).not.toHaveBeenCalled()
  })

  it("0 in select mode replaces the cursor note with a rest of the same slot duration", () => {
    const ctx = makeContext({
      e: makeKey("0"),
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const replaced = newScore.parts[0].measures[0].notes[0]
    expect(replaced.type).toBe("rest")
    expect(replaced.duration).toBe("quarter")
  })

  it("'.' in select mode replaces the cursor note with a dot in place — same slot duration, same id, cursor unchanged, no toolbar activeDuration involved", () => {
    const score = makeScore()
    const originalId = score.parts[0].measures[0].notes[0].id
    const ctx = makeContext({
      e: makeKey("."),
      score,
      editorState: makeEditorState({
        mode: "select",
        activeDuration: "sixteenth", // deliberately different from the note's own duration
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledTimes(1)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const replaced = newScore.parts[0].measures[0].notes[0]
    expect(replaced.type).toBe("dot")
    expect(replaced.duration).toBe("quarter") // the slot's own duration, NOT activeDuration
    expect(replaced.id).toBe(originalId)
    expect(replaced.degree).toBeNull()
    // In-place, not a consume-forward insert.
    expect(ctx.setEditorState).not.toHaveBeenCalled()
    expect(newScore.parts[0].measures[0].notes.length).toBe(score.parts[0].measures[0].notes.length)
  })

  it("'.' in input mode still inserts a dot after the cursor note using activeDuration (unchanged insert behavior)", () => {
    const ctx = makeContext({
      e: makeKey("."),
      editorState: makeEditorState({
        mode: "input",
        activeDuration: "quarter",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledTimes(1)
    expect(ctx.setEditorState).toHaveBeenCalled()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    // Pushes/replaces forward via placeSequence, consuming the rest that was there.
    expect(newScore.parts[0].measures[0].notes[0].type).toBe("dot")
  })

  it("Shift+digit duration in select mode re-places the cursor note and keeps the cursor (task 4.2)", () => {
    const ctx = makeContext({
      e: makeKey("4", { shiftKey: true }),
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledTimes(1)
    expect(ctx.setEditorState).toHaveBeenCalledWith(
      expect.objectContaining({ activeDuration: "eighth", cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 } }),
    )
  })

  it("Shift+digit duration in input mode only sets activeDuration (unchanged, deferred)", () => {
    const ctx = makeContext({
      e: makeKey("4", { shiftKey: true }),
      editorState: makeEditorState({
        mode: "input",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
    expect(ctx.setEditorState).toHaveBeenCalledWith({ activeDuration: "eighth" })
  })

  it("entered notes in input mode are plain — no pre-armed accidental/articulation state", () => {
    const ctx = makeContext({
      e: makeKey("1"),
      editorState: makeEditorState({
        mode: "input",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const entered = newScore.parts[0].measures[0].notes[0]
    expect(entered.accidental).toBeNull()
    expect(entered.articulations).toEqual([])
  })
})

// ── Arrow-map navigation ─────────────────────────────────────────────────────

describe("arrow navigation", () => {
  it.each([
    ["ArrowRight", 1],
    ["ArrowLeft", 0], // clamped at start
  ])("%s from (m0,n0) moves noteIndex to %i", (key, expectedNoteIndex) => {
    const ctx = makeContext({
      e: makeKey(key),
      editorState: makeEditorState({
        mode: "input",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledOnce()
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.cursorPosition).toEqual({ partId: "p1", measureIndex: 0, noteIndex: expectedNoteIndex })
    expect(patch.activePart).toBe("p1")
  })

  it("ArrowDown moves to the next visible part, syncing activePart", () => {
    const ctx = makeContext({
      e: makeKey("ArrowDown"),
      score: makeScore([makePart("p1", "S"), makePart("p2", "A")]),
      editorState: makeEditorState({
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 2 },
      }),
    })
    dispatchKeyDown(ctx)
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.cursorPosition?.partId).toBe("p2")
    expect(patch.activePart).toBe("p2")
  })
})

// ── Lyrics mode ──────────────────────────────────────────────────────────────

describe("lyrics mode", () => {
  it("printable character appends to the lyric draft without touching the score", () => {
    const ctx = makeContext({
      e: makeKey("a"),
      editorState: makeEditorState({
        mode: "lyrics",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        lyricDraft: "l",
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
    expect(ctx.setEditorState).toHaveBeenCalledWith({ lyricDraft: "la" })
  })
})

describe("lyrics mode — range selection and lyric clipboard", () => {
  // Runs keys against a live score/editorState so multi-key sequences see each other's writes.
  function session(initial: Score, patch: Partial<EditorState>) {
    const state = { score: initial, editorState: makeEditorState(patch) }
    const setScoreCalls: Score[] = []
    function press(key: string, mods: Partial<Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">> = {}) {
      const ctx = makeContext({
        e: makeKey(key, mods),
        score: state.score,
        editorState: state.editorState,
        setScore: ((next: Score) => { state.score = next; setScoreCalls.push(next) }) as KeyContext["setScore"],
        setEditorState: ((p: Partial<EditorState>) => { state.editorState = { ...state.editorState, ...p } }) as KeyContext["setEditorState"],
      })
      dispatchKeyDown(ctx)
      return ctx
    }
    return { state, press, setScoreCalls }
  }

  function lyricScore(): Score {
    const score = makeScore([makePart("p1", "S", 1), makePart("p2", "A", 1)])
    const ids = score.parts[0].measures[0].notes.map((n) => n.id)
    score.parts[0].lyricLines = [{ verseNumber: 1, syllables: { [ids[0]]: { text: "la", connector: "none" }, [ids[1]]: { text: "do", connector: "none" } } }]
    score.parts[1].lyricLines = [{ verseNumber: 1, syllables: {} }]
    return score
  }

  const start = { mode: "lyrics" as const, cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 }, lyricDraft: "la" }

  it("two Shift+→ presses select three slots and commit the typed draft", () => {
    const { state, press } = session(lyricScore(), { ...start, lyricDraft: "mi" })
    press("ArrowRight", { shiftKey: true })
    press("ArrowRight", { shiftKey: true })
    const ids = state.score.parts[0].measures[0].notes.map((n) => n.id)
    expect(state.editorState.selection).toEqual(ids.slice(0, 3))
    expect(state.score.parts[0].lyricLines[0].syllables[ids[0]].text).toBe("mi")
    expect(state.editorState.cursorPosition?.noteIndex).toBe(2)
  })

  it("a plain → clears the selection", () => {
    const { state, press } = session(lyricScore(), start)
    press("ArrowRight", { shiftKey: true })
    expect(state.editorState.selection).not.toBeNull()
    press("ArrowRight")
    expect(state.editorState.selection).toBeNull()
    expect(state.editorState.selectionAnchor).toBeNull()
  })

  it("Delete with a range clears the active verse there in one write, keeping the notes", () => {
    const { state, press, setScoreCalls } = session(lyricScore(), start)
    press("ArrowRight", { shiftKey: true })
    press("Delete")
    expect(setScoreCalls).toHaveLength(1)
    expect(state.score.parts[0].lyricLines[0].syllables).toEqual({})
    expect(state.score.parts[0].measures).toBe(lyricScoreMeasuresRef(state.score))
    expect(state.editorState.selection).toBeNull()
  })

  it("a copied lyric run pastes onto lyrics from select mode, leaving notes untouched", () => {
    const base = lyricScore()
    setClipboard({ kind: "lyrics", entries: [{ text: "x", connector: "none" }] })
    const sel = session(base, { mode: "select", cursorPosition: { partId: "p2", measureIndex: 0, noteIndex: 0 } })
    sel.press("v", { ctrlKey: true })
    const target = sel.state.score.parts[1]
    expect(target.lyricLines[0].syllables[target.measures[0].notes[0].id]?.text).toBe("x")
    expect(target.measures[0].notes[0].type).toBe("rest")
  })

  it("a copied note run is not pasted by lyrics-mode Ctrl+V, and a lyric copy then replaces it", () => {
    const base = lyricScore()
    setClipboard({ schemaVersion: 1, sourcePartId: "p1", notes: [{ ...base.parts[0].measures[0].notes[0], id: "copied", type: "note", degree: 5 }], slurs: [], annotations: [], lyrics: [], tickLength: 120 })
    const lyr = session(base, { ...start, cursorPosition: { partId: "p2", measureIndex: 0, noteIndex: 0 }, activePart: "p2", lyricDraft: "" })
    lyr.press("v", { ctrlKey: true })
    expect(lyr.setScoreCalls).toHaveLength(0)
  })

  it("Ctrl+C then Ctrl+V in lyrics mode copies a selected range across parts", () => {
    const { state, press } = session(lyricScore(), start)
    press("ArrowRight", { shiftKey: true })
    press("c", { ctrlKey: true })
    state.editorState = { ...state.editorState, cursorPosition: { partId: "p2", measureIndex: 0, noteIndex: 0 }, activePart: "p2", selection: null, selectionAnchor: null }
    press("v", { ctrlKey: true })
    const target = state.score.parts[1]
    const texts = target.measures[0].notes.map((n) => target.lyricLines[0].syllables[n.id]?.text)
    expect(texts.slice(0, 2)).toEqual(["la", "do"])
  })
})

function lyricScoreMeasuresRef(score: Score) { return score.parts[0].measures }

// ── Annotation mode ──────────────────────────────────────────────────────────

describe("annotation mode", () => {
  it("Escape on a single selection clears the cursor and selections but keeps the mode", () => {
    const ctx = makeContext({
      e: makeKey("Escape"),
      editorState: makeEditorState({ mode: "annotation", selectedAnnotationId: "a1", cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 } }),
    })
    dispatchKeyDown(ctx)
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch).toMatchObject({ selectedAnnotationId: null, cursorPosition: null, selection: null })
    expect("mode" in patch).toBe(false)
    expect(ctx.setUiState).toHaveBeenCalledWith({ panelMode: "none" })
  })

  it("Shift+ArrowRight extends a range selection over the same slot sequence as plain arrows", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = score.parts[0].measures[0].notes
    const ctx = makeContext({
      e: makeKey("ArrowRight", { shiftKey: true }),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith(
      expect.objectContaining({ selection: [notes[0].id, notes[1].id] }),
    )
  })

  it("a plain arrow after a Shift+arrow range walks the same sequence (collapses to one slot)", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const ctx = makeContext({
      e: makeKey("ArrowRight"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 1 },
        annotationBand: "part",
      }),
    })
    dispatchKeyDown(ctx)
    // Plain-arrow branch — unaffected by the Shift+arrow addition, still moves via annotationCursorStep.
    expect(ctx.setEditorState).toHaveBeenCalledWith(
      expect.objectContaining({ cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 2 } }),
    )
  })

  it("Escape on a range selection collapses it to the single cursor slot, nothing more", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = score.parts[0].measures[0].notes
    const ctx = makeContext({
      e: makeKey("Escape"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 1 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: [notes[0].id, notes[1].id],
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith(expect.objectContaining({ selectionAnchor: null, selection: null }))
    expect(ctx.setEditorState).not.toHaveBeenCalledWith(expect.objectContaining({ cursorPosition: null }))
    expect(ctx.setEditorState).not.toHaveBeenCalledWith(expect.objectContaining({ mode: expect.anything() }))
  })

  it("Delete removes the selected annotation and leaves an active range selection untouched (annotation-first)", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = score.parts[0].measures[0].notes
    score.annotations = [
      { id: "h1", partId: "p1", measureIndex: 0, noteId: notes[0].id, endNoteId: notes[1].id, type: "hairpin", value: "cresc", italic: false },
    ]
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: "h1",
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: [notes[0].id, notes[1].id],
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(newScore.annotations).toHaveLength(0)
    expect(newScore.parts[0].measures[0].notes.map((n: { id: string }) => n.id)).toEqual(notes.map((n) => n.id))
    // Range selection is never touched by this branch.
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(patch.selection).toBeUndefined()
  })

  it("Delete is inert in annotation mode when no annotation is selected", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: null,
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
    expect(ctx.setEditorState).not.toHaveBeenCalled()
  })

  it("Delete reselects the remaining top-of-stack annotation at the same slot instead of clearing selection", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    score.annotations = [
      { id: "a1", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a1", italic: false },
      { id: "a2", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a2", italic: false },
    ]
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: "a2",
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedAnnotationId: "a1" })
  })

  it("Delete clears selection when no annotation remains at the slot", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    score.annotations = [
      { id: "a1", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a1", italic: false },
    ]
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: "a1",
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedAnnotationId: null })
  })

  it("Alt+ArrowUp cycles to the next stack member with wrap-around", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    score.annotations = [
      { id: "a1", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a1", italic: false },
      { id: "a2", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a2", italic: false },
      { id: "a3", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a3", italic: false },
    ]
    const ctx = makeContext({
      e: makeKey("ArrowUp", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: "a3",
      }),
    })
    dispatchKeyDown(ctx)
    // Wraps from the last member back to the first.
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedAnnotationId: "a1" })
  })

  it("Alt+ArrowUp/Down takes priority over plain band navigation", () => {
    const score = makeScore([makePart("p1", "S", 1), makePart("p2", "A", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    score.annotations = [
      { id: "a1", partId: "p1", measureIndex: 0, noteId, endNoteId: null, type: "text", value: "a1", italic: false },
    ]
    const ctx = makeContext({
      e: makeKey("ArrowDown", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        annotationBand: "part",
        selectedAnnotationId: "a1",
      }),
    })
    dispatchKeyDown(ctx)
    // Band must NOT change (would have set annotationBand via the plain-arrow branch).
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.annotationBand).toBeUndefined()
    expect(patch.cursorPosition).toBeUndefined()
  })
})

// ── Selected slur ────────────────────────────────────────────────────────────

describe("selected slur Delete branch", () => {
  it("Delete removes the selected slur instead of converting the cursor note to a rest", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = score.parts[0].measures[0].notes
    score.slurs = [{ id: "slur-1", partId: "p1", startNoteId: notes[0].id, endNoteId: notes[1].id, direction: "above" }]
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selectedSlurId: "slur-1",
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.slurs).toHaveLength(0)
    // The cursor note itself must be untouched — still a rest (delete-to-rest never ran).
    expect(newScore.parts[0].measures[0].notes[0].type).toBe("rest")
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedSlurId: null })
  })

  it("Delete without a selected slur falls through to delete-to-rest as before", () => {
    const ctx = makeContext({
      e: makeKey("Delete"),
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selectedSlurId: null,
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
  })
})

describe("range Delete in note entry modes", () => {
  function rangeContext(mode: "select" | "input") {
    const score = makeScore([makePart("p1", "S", 2)])
    const m0 = score.parts[0].measures[0].notes
    const m1 = score.parts[0].measures[1].notes
    const ids = [m0[2].id, m0[3].id, m1[0].id, m1[1].id]
    const ctx = makeContext({
      e: makeKey("Delete"),
      score,
      editorState: makeEditorState({
        mode,
        cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 1 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 2 },
        selection: ids,
      }),
    })
    return { ctx, ids, score }
  }

  for (const mode of ["select", "input"] as const) {
    it(`${mode} mode: deletes a two-measure range in one setScore, clears the selection, cursors the first rest`, () => {
      const { ctx, ids } = rangeContext(mode)
      dispatchKeyDown(ctx)
      expect(ctx.setScore).toHaveBeenCalledOnce()
      const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
      const notes = [...newScore.parts[0].measures[0].notes, ...newScore.parts[0].measures[1].notes]
      expect(notes.every((n) => !ids.includes(n.id))).toBe(true)
      const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
      expect(patch.selection).toBeNull()
      expect(patch.selectionAnchor).toBeNull()
      expect(patch.cursorPosition).toEqual({ partId: "p1", measureIndex: 0, noteIndex: 2 })
    })
  }

  it("a partial triplet selection expands to the whole group", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = score.parts[0].measures[0].notes
    const ratio = { actual: 3, normal: 2 }
    notes[0] = { ...notes[0], duration: "eighth", tuplet: { position: "start", ratio } }
    notes[1] = { ...notes[1], duration: "eighth", tuplet: { position: "middle", ratio } }
    notes[2] = { ...notes[2], duration: "eighth", tuplet: { position: "end", ratio } }
    const tupletIds = [notes[0].id, notes[1].id, notes[2].id]
    const ctx = makeContext({
      e: makeKey("Backspace"),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 2 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 1 },
        selection: [tupletIds[1], tupletIds[2]],
      }),
    })
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const after = newScore.parts[0].measures[0].notes
    expect(after.slice(0, 3).every((n) => n.type === "rest" && !tupletIds.includes(n.id))).toBe(true)
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.cursorPosition).toEqual({ partId: "p1", measureIndex: 0, noteIndex: 0 })
  })

  it("a selected slur still takes priority over a range delete", () => {
    const { ctx } = rangeContext("select")
    ctx.score.slurs = [{ id: "slur-1", partId: "p1", startNoteId: "x", endNoteId: "y", direction: "above" }]
    ctx.editorState = { ...ctx.editorState, selectedSlurId: "slur-1" }
    dispatchKeyDown(ctx)
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.slurs).toHaveLength(0)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedSlurId: null })
  })
})

describe("B opens measure properties", () => {
  const cursor = { partId: "p1", measureIndex: 1, noteIndex: 0 }

  it("sets the selected measure and opens the measure panel", () => {
    const ctx = makeContext({ e: makeKey("b", { code: "KeyB" }), editorState: makeEditorState({ mode: "select", cursorPosition: cursor }) })
    dispatchKeyDown(ctx)
    expect(ctx.e.preventDefault).toHaveBeenCalled()
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedMeasureIndex: 1 })
    expect(ctx.setUiState).toHaveBeenCalledWith({ panelMode: "measure" })
  })

  it("works in input mode and with Caps Lock (key B, no shift)", () => {
    const ctx = makeContext({ e: makeKey("B", { code: "KeyB" }), editorState: makeEditorState({ mode: "input", cursorPosition: cursor }) })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selectedMeasureIndex: 1 })
    expect(ctx.setUiState).toHaveBeenCalledWith({ panelMode: "measure" })
  })

  it("Shift+B does nothing", () => {
    const ctx = makeContext({ e: makeKey("B", { code: "KeyB", shiftKey: true }), editorState: makeEditorState({ mode: "select", cursorPosition: cursor }) })
    dispatchKeyDown(ctx)
    expect(ctx.setUiState).not.toHaveBeenCalled()
    expect(ctx.setEditorState).not.toHaveBeenCalled()
  })

  it("does nothing without a cursor", () => {
    const ctx = makeContext({ e: makeKey("b", { code: "KeyB" }), editorState: makeEditorState({ mode: "select" }) })
    dispatchKeyDown(ctx)
    expect(ctx.setUiState).not.toHaveBeenCalled()
  })

  it("in lyrics mode, b goes to the draft", () => {
    const ctx = makeContext({ e: makeKey("b", { code: "KeyB" }), editorState: makeEditorState({ mode: "lyrics", cursorPosition: cursor, lyricDraft: "a" }) })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ lyricDraft: "ab" })
    expect(ctx.setUiState).not.toHaveBeenCalled()
  })
})

// ── Tuplet toggle: Alt+2–Alt+7 ────────────────────────────────────────────────

describe("tuplet toggle (Alt+digit)", () => {
  function makeNoteAt(id: string, degree: 1 | 2 | 3 | 4): import("@/src/model").Note {
    return {
      id, type: "note", degree, octave: 0, accidental: null,
      duration: "quarter", voice: 1, tuplet: null, tied: false, articulations: [],
    }
  }

  it("Alt+3 with a 2-note selection applies a triplet (2 original + 1 auto-rest)", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = [makeNoteAt("n0", 1), makeNoteAt("n1", 2), makeNoteAt("n2", 3), makeNoteAt("n3", 4)]
    score.parts[0].measures[0] = { ...score.parts[0].measures[0], notes }
    const ctx = makeContext({
      e: makeKey("3", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ["n0", "n1"],
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const tuplet = newScore.parts[0].measures[0].notes.slice(0, 3)
    expect(tuplet.every((n) => n.tuplet?.ratio.actual === 3)).toBe(true)
    expect(tuplet.map((n) => n.type)).toEqual(["note", "note", "rest"])
  })

  it("Alt+3 with a 3-note selection (all quarters) is rejected — 3 quarters compress to a non-representable 180-tick member duration", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = [makeNoteAt("n0", 1), makeNoteAt("n1", 2), makeNoteAt("n2", 3), makeNoteAt("n3", 4)]
    score.parts[0].measures[0] = { ...score.parts[0].measures[0], notes }
    const ctx = makeContext({
      e: makeKey("3", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ["n0", "n1", "n2"],
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
  })

  it("Alt+2 with a 3-note selection over-fills a duplet — applies anyway, dropping the 3rd note (a warning, not a reject)", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = [makeNoteAt("n0", 1), makeNoteAt("n1", 2), makeNoteAt("n2", 3), makeNoteAt("n3", 4)]
    score.parts[0].measures[0] = { ...score.parts[0].measures[0], notes }
    const ctx = makeContext({
      e: makeKey("2", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ["n0", "n1", "n2"],
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const duplet = newScore.parts[0].measures[0].notes.slice(0, 2)
    expect(duplet.every((n) => n.tuplet?.ratio.actual === 2)).toBe(true)
    expect(duplet.map((n) => n.degree)).toEqual([1, 2])
    // The 3rd selected note ("n2"/degree 3) is gone — only 2 duplet members + the
    // untouched follow-on note "n3"/degree 4 remain.
    expect(newScore.parts[0].measures[0].notes[2].degree).toBe(4)
  })

  it("falls back to the cursor's own note when nothing is selected, and always allows it", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const notes = [makeNoteAt("n0", 1), makeNoteAt("n1", 2), makeNoteAt("n2", 3), makeNoteAt("n3", 4)]
    score.parts[0].measures[0] = { ...score.parts[0].measures[0], notes }
    const ctx = makeContext({
      e: makeKey("3", { altKey: true }),
      score,
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: null,
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    const tuplet = newScore.parts[0].measures[0].notes.slice(0, 3)
    expect(tuplet.every((n) => n.duration === "eighth" && n.tuplet?.ratio.actual === 3)).toBe(true)
    expect(tuplet[0].type).toBe("note")
    expect(tuplet[1].type).toBe("rest")
    expect(tuplet[2].type).toBe("rest")
  })
})

// ── Ctrl+Shift+M collapse dispatch ───────────────────────────────────────────

describe("Ctrl+Shift+M", () => {
  it("expands when the cursor is on a collapsed block", () => {
    const score = makeScore([makePart("p1", "S", 4)])
    score.measureProperties[1] = { ...score.measureProperties[1], collapsed: true, collapseGroupSize: 2 }
    score.measureProperties[2] = { ...score.measureProperties[2], collapsed: true, collapseGroupSize: null }
    const ctx = makeContext({
      e: makeKey("M", { ctrlKey: true, shiftKey: true }),
      score,
      editorState: makeEditorState({
        cursorPosition: { partId: "p1", measureIndex: 1, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.measureProperties[1].collapsed).toBe(false)
    expect(newScore.measureProperties[2].collapsed).toBe(false)
  })

  it("collapses the selection's rest-only measure column", () => {
    const score = makeScore([makePart("p1", "S", 4)])
    const selection = [
      ...score.parts[0].measures[1].notes.map((n) => n.id),
      ...score.parts[0].measures[2].notes.map((n) => n.id),
    ]
    const ctx = makeContext({
      e: makeKey("M", { ctrlKey: true, shiftKey: true }),
      score,
      editorState: makeEditorState({
        cursorPosition: { partId: "p1", measureIndex: 2, noteIndex: 3 },
        selectionAnchor: { partId: "p1", measureIndex: 1, noteIndex: 0 },
        selection,
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    const newScore = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(newScore.measureProperties[1].collapsed).toBe(true)
    expect(newScore.measureProperties[1].collapseGroupSize).toBe(2)
    expect(newScore.measureProperties[2].collapsed).toBe(true)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selection: null, selectionAnchor: null })
  })
})

describe("mode changes are explicit (Escape never switches mode)", () => {
  const cursor = { partId: "p1", measureIndex: 0, noteIndex: 0 }

  it("Escape in input mode clears the selection but keeps the mode", () => {
    const ctx = makeContext({ e: makeKey("Escape"), editorState: makeEditorState({ mode: "input", cursorPosition: cursor, selection: ["x", "y"], selectionAnchor: cursor }) })
    dispatchKeyDown(ctx)
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0][0] as Partial<EditorState>
    expect(patch.selection).toBeNull()
    expect("mode" in patch).toBe(false)
  })

  it("Escape in lyrics mode keeps the mode (and commits the draft, like a void click)", () => {
    const ctx = makeContext({ e: makeKey("Escape"), editorState: makeEditorState({ mode: "lyrics", cursorPosition: cursor, lyricDraft: "la" }) })
    dispatchKeyDown(ctx)
    const calls = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls
    expect(calls.every(([patch]) => !("mode" in patch))).toBe(true)
  })

  it("Ctrl+Alt+S enters select mode from lyrics, committing the draft", () => {
    const score = makeScore([makePart("p1", "S", 2)])
    score.parts[0].lyricLines = [{ verseNumber: 1, syllables: {} }]
    const ctx = makeContext({ e: makeKey("s", { ctrlKey: true, altKey: true, code: "KeyS" }), score, editorState: makeEditorState({ mode: "lyrics", cursorPosition: cursor, lyricDraft: "la" }) })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).toHaveBeenCalledOnce()
    expect(ctx.setEditorState).toHaveBeenCalledWith(expect.objectContaining({ mode: "select", lyricDraft: "" }))
  })
})

describe("direct mode-to-mode switching", () => {
  const cursor = { partId: "p1", measureIndex: 0, noteIndex: 0 }
  it("Ctrl+Alt+L switches from annotation mode to lyrics", () => {
    const ctx = makeContext({ e: makeKey("l", { ctrlKey: true, altKey: true, code: "KeyL" }), editorState: makeEditorState({ mode: "annotation", cursorPosition: cursor }) })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith(expect.objectContaining({ mode: "lyrics" }))
  })
  it("Ctrl+Alt+I switches from lyrics mode to input; plain i does not enter input", () => {
    const ctx = makeContext({ e: makeKey("i", { ctrlKey: true, altKey: true, code: "KeyI" }), editorState: makeEditorState({ mode: "lyrics", cursorPosition: cursor }) })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith(expect.objectContaining({ mode: "input" }))
    const plain = makeContext({ e: makeKey("i", { code: "KeyI" }), editorState: makeEditorState({ mode: "select", cursorPosition: cursor }) })
    dispatchKeyDown(plain)
    expect(plain.setEditorState).not.toHaveBeenCalled()
  })
})

describe("Escape steps back one level at a time", () => {
  it("with no cursor, Escape returns to select mode", () => {
    const ctx = makeContext({ e: makeKey("Escape"), editorState: makeEditorState({ mode: "lyrics", cursorPosition: null }) })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith(expect.objectContaining({ mode: "select" }))
  })
})

// ── Divisi voice lines ───────────────────────────────────────────────────────

describe("divisi voice-line keys", () => {
  const pitch = { degree: 3 as const, octave: 0, accidental: null }
  // Note 0 splits to 2 lines, note 1 is plain; notes are pitched quarters.
  function splitScore(): Score {
    const part = makePart("p1", "S", 1)
    part.measures[0].notes = part.measures[0].notes.map((rest, i) => ({
      ...rest, type: "note" as const, degree: 1 as const, octave: 0,
      ...(i === 0 ? { divisi: [pitch] } : {}),
    }))
    return makeScore([part])
  }
  const cursor = (noteIndex: number) => ({ partId: "p1", measureIndex: 0, noteIndex })

  function press(key: string, options: { mods?: Partial<Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey">>; line?: 1 | 2 | 3; noteIndex?: number; mode?: EditorState["mode"] } = {}) {
    const score = splitScore()
    const ctx = makeContext({
      score,
      e: makeKey(key, options.mods),
      editorState: makeEditorState({ mode: options.mode ?? "select", cursorPosition: cursor(options.noteIndex ?? 0), cursorVoiceLine: options.line ?? 1 }),
    })
    dispatchKeyDown(ctx)
    const written = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Score | undefined
    const patch = (ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Partial<EditorState> | undefined
    return { ctx, written, patch, note: written?.parts[0].measures[0].notes[options.noteIndex ?? 0] }
  }

  it("Alt+↓ / Alt+↑ move along the stack, onto the empty line, in select and input mode", () => {
    for (const mode of ["select", "input"] as const) {
      expect(press("ArrowDown", { mods: { altKey: true }, mode }).patch).toEqual({ cursorVoiceLine: 2 })
      expect(press("ArrowDown", { mods: { altKey: true }, mode, line: 2 }).patch).toEqual({ cursorVoiceLine: 3 })
      expect(press("ArrowUp", { mods: { altKey: true }, mode, line: 2 }).patch).toEqual({ cursorVoiceLine: 1 })
    }
  })

  it("Alt+↓ stops at the first empty line", () => {
    expect(press("ArrowDown", { mods: { altKey: true }, noteIndex: 1 }).patch).toEqual({ cursorVoiceLine: 2 })
    expect(press("ArrowDown", { mods: { altKey: true }, noteIndex: 1, line: 2 }).patch).toEqual({ cursorVoiceLine: 2 })
  })

  it("annotation mode still cycles stacks on Alt+↓", () => {
    const { ctx } = press("ArrowDown", { mods: { altKey: true }, mode: "annotation" })
    expect((ctx.setEditorState as ReturnType<typeof vi.fn>).mock.calls.some(([p]) => "cursorVoiceLine" in (p as object))).toBe(false)
  })

  it("1–7 on an empty line creates the split pitch without moving the cursor, also in input mode", () => {
    for (const mode of ["select", "input"] as const) {
      const { note, ctx } = press("5", { line: 2, noteIndex: 1, mode })
      expect(note?.divisi).toEqual([{ degree: 5, octave: 0, accidental: null }])
      expect(note?.degree).toBe(1)
      expect((ctx.setEditorState as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled()
    }
  })

  it("1–7 on line 2 replaces that pitch only", () => {
    const { note } = press("6", { line: 2 })
    expect(note?.divisi?.[0].degree).toBe(6)
    expect(note?.degree).toBe(1)
  })

  it("octave and accidental keys act on line 2 only", () => {
    const octave = press("ArrowUp", { mods: { ctrlKey: true }, line: 2 }).note
    expect(octave?.divisi?.[0].octave).toBe(1)
    expect(octave?.octave).toBe(0)
    const flat = press("F", { mods: { shiftKey: true }, line: 2 }).note
    expect(flat?.divisi?.[0].accidental).toBe("flat")
    expect(flat?.accidental).toBeNull()
    expect(press("/", { line: 2 }).note?.divisi?.[0].accidental).toBe("sharp")
  })

  it("Delete removes the line and re-clamps the cursor line", () => {
    const { note, patch } = press("Delete", { line: 2 })
    expect(note && "divisi" in note).toBe(false)
    expect(patch).toEqual({ cursorVoiceLine: 1 })
  })

  it("0 is ignored on line 2", () => {
    expect(press("0", { line: 2 }).written).toBeUndefined()
  })

  it("a duration key on line 2 acts on the note", () => {
    const { written } = press("4", { mods: { shiftKey: true }, line: 2 })
    expect(written?.parts[0].measures[0].notes[0].duration).toBe("eighth")
    expect(written?.parts[0].measures[0].notes[0].divisi).toHaveLength(1)
  })

  it("on line 1 the existing keys are unchanged", () => {
    const { note } = press("6", { line: 1 })
    expect(note?.degree).toBe(6)
    expect(note?.divisi).toHaveLength(1)
  })
})

// ── Improvements batch 25–35 ─────────────────────────────────────────────────

describe("x flips the slur that exactly spans the range selection", () => {
  function slurScore(): Score {
    const score = makeScore([makePart("p1", "S", 1)])
    const ids = score.parts[0].measures[0].notes.map((n) => n.id)
    return { ...score, slurs: [{ id: "sl", partId: "p1", startNoteId: ids[0], endNoteId: ids[2], direction: "above" }] }
  }

  it("flips it with no slur selected", () => {
    const score = slurScore()
    const ids = score.parts[0].measures[0].notes.map((n) => n.id)
    const ctx = makeContext({
      e: makeKey("x"),
      score,
      editorState: makeEditorState({
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 2 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ids.slice(0, 3),
      }),
    })
    dispatchKeyDown(ctx)
    const next = (ctx.setScore as ReturnType<typeof vi.fn>).mock.calls[0][0] as Score
    expect(next.slurs[0].direction).toBe("below")
  })

  it("does nothing when the selection only partly matches", () => {
    const score = slurScore()
    const ids = score.parts[0].measures[0].notes.map((n) => n.id)
    const ctx = makeContext({
      e: makeKey("x"),
      score,
      editorState: makeEditorState({
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 1 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ids.slice(0, 2),
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
  })
})

describe("copy in annotation mode", () => {
  it("Ctrl+C copies the band's marks only, not the notes", () => {
    const base = makeScore()
    const ids = base.parts[0].measures[0].notes.map((n) => n.id)
    const score: Score = {
      ...base,
      annotations: [
        { id: "dyn", partId: "p1", measureIndex: 0, noteId: ids[0], endNoteId: null, type: "dynamic", value: "p", italic: true },
        { id: "hp", partId: "p1", measureIndex: 0, noteId: ids[0], endNoteId: ids[1], type: "hairpin", value: "cresc", italic: false },
        { id: "sys", partId: null, measureIndex: 0, noteId: ids[0], endNoteId: null, type: "text", value: "rit.", italic: true },
      ],
    }
    const ctx = makeContext({
      e: makeKey("c", { ctrlKey: true }),
      score,
      editorState: makeEditorState({
        mode: "annotation",
        annotationBand: "part",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 1 },
        selectionAnchor: { partId: "p1", measureIndex: 0, noteIndex: 0 },
        selection: ids.slice(0, 2),
      }),
    })
    dispatchKeyDown(ctx)
    const clip = getClipboard()
    expect(clip && "kind" in clip ? clip.kind : null).toBe("annotations")
    expect(clip && "kind" in clip && clip.kind === "annotations" ? clip.entries.map((e) => e.type).sort() : []).toEqual(["dynamic", "hairpin"])
    expect(ctx.setUiState).not.toHaveBeenCalled()
  })
})

describe("normalizeMacModifiers", () => {
  it("presents Cmd as Ctrl and upper-cases Shift+letter", () => {
    const e = normalizeMacModifiers(makeKey("z", { metaKey: true, shiftKey: true }))
    expect(e.ctrlKey).toBe(true)
    expect(e.metaKey).toBe(false)
    expect(e.key).toBe("Z")
  })

  it("Cmd+Shift+Z redoes", () => {
    const ctx = makeContext({ e: normalizeMacModifiers(makeKey("z", { metaKey: true, shiftKey: true })) })
    expect(handleGlobalKey(ctx)).toBe(true)
    expect(ctx.redo).toHaveBeenCalledOnce()
  })

  it("leaves events without Cmd untouched", () => {
    const original = makeKey("a", { ctrlKey: true })
    expect(normalizeMacModifiers(original)).toBe(original)
  })
})

describe("describeClipboardCopy — the toast names the clipboard and its contents", () => {
  it("notes: counts notes and what rides along", () => {
    const score = makeScore()
    const notes = score.parts[0].measures[0].notes.slice(0, 2).map((n) => ({ ...n, type: "note" as const, degree: 1 as const }))
    const { title, description } = describeClipboardCopy({
      schemaVersion: 1, sourcePartId: "p1", notes, tickLength: 0,
      slurs: [{ startNoteId: notes[0].id, endNoteId: notes[1].id, direction: "above" }],
      annotations: [],
      lyrics: [{ verseIndex: 0, noteId: notes[0].id, syllable: { text: "la", connector: "none" } }],
    }, "Copied")
    expect(title).toBe("Copied notes")
    expect(description).toMatch(/^2 notes with 1 slur, 1 lyric syllable\./)
  })

  it("lyrics only and chords only", () => {
    expect(describeClipboardCopy({ kind: "lyrics", entries: [{ text: "a", connector: "none" }, null] }, "Cut").title).toBe("Cut lyrics only")
    expect(describeClipboardCopy({ kind: "chords", entries: ["C", null, "G"] }, "Copied").description).toMatch(/^2 chords\./)
  })
})

// ── Keys inside dialogs and menus ────────────────────────────────────────────
describe("handleWindowKeyDown: overlays keep their keys", () => {
  // Node environment: a target only needs closest().
  const inOverlay = { tagName: "BUTTON", closest: () => ({}) }
  const onPage = { tagName: "BUTTON", closest: () => null }

  function press(key: string, target: object, mods: Parameters<typeof makeKey>[1] = {}) {
    const e = { ...makeKey(key, mods), target, preventDefault: vi.fn() } as unknown as KeyboardEvent
    const store = makeContext({
      e,
      editorState: makeEditorState({ mode: "input", cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 } }),
      onSaveFile: vi.fn(),
    })
    handleWindowKeyDown(e, store)
    return { e, store }
  }

  it.each([" ", "Enter", "1", "Delete", "Escape", "ArrowRight", "?"])("ignores %j and leaves its default action", (key) => {
    const { e, store } = press(key, inOverlay)
    expect(e.preventDefault).not.toHaveBeenCalled()
    expect(store.setScore).not.toHaveBeenCalled()
    expect(store.setEditorState).not.toHaveBeenCalled()
    expect(store.setUiState).not.toHaveBeenCalled()
  })

  it("still handles score keys outside an overlay", () => {
    expect(press(" ", onPage).e.preventDefault).toHaveBeenCalled()
    expect(press("1", onPage).store.setScore).toHaveBeenCalled()
  })

  it("still saves from inside an overlay", () => {
    const { e, store } = press("s", inOverlay, { ctrlKey: true })
    expect(e.preventDefault).toHaveBeenCalled()
    expect(store.onSaveFile).toHaveBeenCalled()
  })
})
