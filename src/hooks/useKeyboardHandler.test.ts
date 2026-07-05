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
