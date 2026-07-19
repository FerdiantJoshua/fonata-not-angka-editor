import { describe, it, expect, vi } from "vitest"
import { dispatchKeyDown, handleGlobalKey, type KeyContext } from "./useKeyboardHandler"
import { createMeasure } from "@/src/model/accessors"
import { DEFAULT_DISPLAY_SETTINGS } from "@/src/model"
import type { Score, Part } from "@/src/model"
import type { EditorState } from "@/src/store/useEditorStore"

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makePart(id: string, name: string, measureCount = 2): Part {
  return {
    id,
    name,
    color: "var(--primary)",
    visible: true,
    measures: Array.from({ length: measureCount }, (_, i) =>
      createMeasure(i, { numerator: 4, denominator: 4 }, i === measureCount - 1 ? "final" : "normal"),
    ),
    lyricLines: [],
  }
}

function makeScore(parts: Part[] = [makePart("p1", "S")]): Score {
  return {
    id: "test-score",
    version: "1.0",
    title: "Test",
    subtitle: null,
    composer: null,
    composerLabel: null,
    lyricist: null,
    arranger: null,
    footerText: null,
    keySignature: { type: null, value: 0 },
    tonicMode: "do",
    timeSignature: { numerator: 4, denominator: 4 },
    tempo: { bpm: 100, label: null },
    parts,
    layoutMode: "onePerRow",
    measuresPerRow: 4,
    lineBreaks: [],
    slurs: [],
    annotations: [],
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

function makeEditorState(patch: Partial<EditorState> = {}): EditorState {
  return {
    mode: "select",
    cursorPosition: null,
    selectionAnchor: null,
    selection: null,
    activeDuration: "quarter",
    activeAccidental: null,
    activeOctaveShift: 0,
    activeArticulations: [],
    activePart: null,
    activeLyricLine: 0,
    lyricDraft: "",
    selectedAnnotationId: null,
    annotationBand: "part",
    selectedSlurId: null,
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

  it("pitch key in select mode does not enter a note", () => {
    const ctx = makeContext({
      e: makeKey("1"),
      editorState: makeEditorState({
        mode: "select",
        cursorPosition: { partId: "p1", measureIndex: 0, noteIndex: 0 },
      }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setScore).not.toHaveBeenCalled()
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

// ── Annotation mode ──────────────────────────────────────────────────────────

describe("annotation mode", () => {
  it("Escape exits to select mode and restores the score panel", () => {
    const ctx = makeContext({
      e: makeKey("Escape"),
      editorState: makeEditorState({ mode: "annotation" }),
    })
    dispatchKeyDown(ctx)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ mode: "select" })
    expect(ctx.setUiState).toHaveBeenCalledWith({ panelMode: "score" })
  })

  it("Delete reselects the remaining top-of-stack annotation at the same slot instead of clearing selection", () => {
    const score = makeScore([makePart("p1", "S", 1)])
    const noteId = score.parts[0].measures[0].notes[0].id
    score.annotations = [
      { id: "a1", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a1", italic: false },
      { id: "a2", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a2", italic: false },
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
      { id: "a1", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a1", italic: false },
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
      { id: "a1", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a1", italic: false },
      { id: "a2", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a2", italic: false },
      { id: "a3", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a3", italic: false },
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
      { id: "a1", partId: "p1", measureIndex: 0, noteId, type: "text", value: "a1", italic: false },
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

// ── Selected slur (M7.5) ─────────────────────────────────────────────────────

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

// ── Tuplet toggle: Alt+2–Alt+7 (M7.5-fix) ────────────────────────────────────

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
    for (const part of score.parts) {
      part.measures[1] = { ...part.measures[1], collapsed: true, collapseGroupSize: 2 }
      part.measures[2] = { ...part.measures[2], collapsed: true, collapseGroupSize: null }
    }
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
    expect(newScore.parts[0].measures[1].collapsed).toBe(false)
    expect(newScore.parts[0].measures[2].collapsed).toBe(false)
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
    expect(newScore.parts[0].measures[1].collapsed).toBe(true)
    expect(newScore.parts[0].measures[1].collapseGroupSize).toBe(2)
    expect(newScore.parts[0].measures[2].collapsed).toBe(true)
    expect(ctx.setEditorState).toHaveBeenCalledWith({ selection: null, selectionAnchor: null })
  })
})
