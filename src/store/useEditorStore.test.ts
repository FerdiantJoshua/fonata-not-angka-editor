import { describe, it, expect, beforeEach, vi } from "vitest"
import { parseNotangka } from "@/src/io/notangka-file"
import { DEMO_SCORE } from "@/src/model/demo-score"

const LOCALSTORAGE_KEY = "not-angka-score-v1"
const RECOVERY_KEY = `${LOCALSTORAGE_KEY}-recovery`

class MemoryStorage implements Storage {
  private store = new Map<string, string>()
  get length() { return this.store.size }
  clear() { this.store.clear() }
  getItem(key: string) { return this.store.has(key) ? this.store.get(key)! : null }
  key(index: number) { return Array.from(this.store.keys())[index] ?? null }
  removeItem(key: string) { this.store.delete(key) }
  setItem(key: string, value: string) { this.store.set(key, value) }
}

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage())
  vi.resetModules()
})

describe("useEditorStore hydration", () => {
  it("agrees with parseNotangka on the same bare-score content", async () => {
    const content = JSON.stringify(DEMO_SCORE)
    localStorage.setItem(LOCALSTORAGE_KEY, content)

    const { useEditorStore } = await import("./useEditorStore")
    const hydrated = useEditorStore.getState().score

    const direct = parseNotangka(content)
    expect(direct.kind).toBe("success")
    if (direct.kind === "success") {
      expect(hydrated).toEqual(direct.score)
    }
  })

  it("falls back to DEMO_SCORE when nothing is saved", async () => {
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().score).toEqual(DEMO_SCORE)
  })

  it("falls back to DEMO_SCORE on malformed storage content", async () => {
    localStorage.setItem(LOCALSTORAGE_KEY, "{ not valid json")

    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().score).toEqual(DEMO_SCORE)
  })
})

describe("useEditorStore hydration recovery", () => {
  it("success: no recovery state, no backup key", async () => {
    localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(DEMO_SCORE))
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().uiState.storageRecovery).toBeNull()
    expect(localStorage.getItem(RECOVERY_KEY)).toBeNull()
  })

  it("hard failure: demo score, kind 'hard', raw string backed up", async () => {
    localStorage.setItem(LOCALSTORAGE_KEY, "{ not valid json")
    const { useEditorStore } = await import("./useEditorStore")
    const { score, uiState } = useEditorStore.getState()
    expect(score).toEqual(DEMO_SCORE)
    expect(uiState.storageRecovery).toEqual(expect.objectContaining({ kind: "hard", raw: "{ not valid json" }))
    expect(localStorage.getItem(RECOVERY_KEY)).toBe("{ not valid json")
  })

  it("soft failure: partial score kept, kind 'soft', raw string backed up", async () => {
    const raw = JSON.stringify({ ...DEMO_SCORE, title: 123 })
    localStorage.setItem(LOCALSTORAGE_KEY, raw)
    const { useEditorStore } = await import("./useEditorStore")
    const { score, uiState } = useEditorStore.getState()
    expect(uiState.storageRecovery).toEqual(expect.objectContaining({ kind: "soft", raw }))
    expect(score.parts.length).toBe(DEMO_SCORE.parts.length)
    expect(localStorage.getItem(RECOVERY_KEY)).toBe(raw)
  })
})

describe("useEditorStore initial panel state", () => {
  const stubMatchMedia = (matches: boolean) =>
    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches, media: query }) })

  it("starts with both panels collapsed on a mobile viewport", async () => {
    stubMatchMedia(true)
    const { useEditorStore } = await import("./useEditorStore")
    const { uiState } = useEditorStore.getState()
    expect(uiState.leftPanelCollapsed).toBe(true)
    expect(uiState.rightPanelCollapsed).toBe(true)
    vi.unstubAllGlobals()
  })

  it("starts with both panels open on a desktop viewport", async () => {
    stubMatchMedia(false)
    const { useEditorStore } = await import("./useEditorStore")
    const { uiState } = useEditorStore.getState()
    expect(uiState.leftPanelCollapsed).toBe(false)
    expect(uiState.rightPanelCollapsed).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe("useEditorStore autosave guard", () => {
  it("never writes the main key while recovery is pending; writes again once cleared", async () => {
    vi.useFakeTimers()
    try {
      localStorage.setItem(LOCALSTORAGE_KEY, "{ not valid json")
      const { useEditorStore } = await import("./useEditorStore")
      const { setUiState, setScore } = useEditorStore.getState()

      setUiState({ zoom: 1.5 })
      setScore({ ...DEMO_SCORE, title: "Edited" })
      vi.advanceTimersByTime(5000)
      expect(localStorage.getItem(LOCALSTORAGE_KEY)).toBe("{ not valid json")

      setUiState({ storageRecovery: null })
      setScore({ ...DEMO_SCORE, title: "After choice" })
      vi.advanceTimersByTime(2500)
      expect(JSON.parse(localStorage.getItem(LOCALSTORAGE_KEY)!).title).toBe("After choice")
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("useEditorStore isDirty tracking", () => {
  it("flips isDirty true on a score edit, leaving undo/redo history intact", async () => {
    const { useEditorStore, useTemporalStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().uiState.isDirty).toBe(false)

    const edited = { ...DEMO_SCORE, title: "Edited Title" }
    useEditorStore.getState().setScore(edited)

    expect(useEditorStore.getState().uiState.isDirty).toBe(true)
    expect(useEditorStore.getState().score.title).toBe("Edited Title")
    expect(useEditorStore.temporal.getState().pastStates.length).toBeGreaterThan(0)
    void useTemporalStore
  })
})

describe("useEditorStore exportPrefs", () => {
  it("defaults to an empty object and can be replaced", async () => {
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().exportPrefs).toEqual({})

    useEditorStore.getState().setExportPrefs({ musicXmlRegisterAnchor: "middle-c" })
    expect(useEditorStore.getState().exportPrefs).toEqual({ musicXmlRegisterAnchor: "middle-c" })
  })

  const EXPORT_PREFS_KEY = "not-angka-export-prefs-v1"
  const SAMPLE_PREFS = { musicxml: { baseOctave: 4, parts: { b: { octaveShift: -1, clef: "bass" } } } }

  it("a reload restores the saved export settings", async () => {
    localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(DEMO_SCORE))
    localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(SAMPLE_PREFS))
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().exportPrefs).toEqual(SAMPLE_PREFS)
  })

  it("setExportPrefs writes the key; New Score's empty object clears it", async () => {
    const { useEditorStore } = await import("./useEditorStore")
    useEditorStore.getState().setExportPrefs(SAMPLE_PREFS)
    expect(JSON.parse(localStorage.getItem(EXPORT_PREFS_KEY)!)).toEqual(SAMPLE_PREFS)
    useEditorStore.getState().setExportPrefs({})
    expect(localStorage.getItem(EXPORT_PREFS_KEY)).toBeNull()
  })

  it("ignores stored export settings when there is no stored score", async () => {
    localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(SAMPLE_PREFS))
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().exportPrefs).toEqual({})
  })

  it("malformed stored settings fall back to empty", async () => {
    localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify(DEMO_SCORE))
    localStorage.setItem(EXPORT_PREFS_KEY, "[1,2]")
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().exportPrefs).toEqual({})
  })

  it("a throwing localStorage breaks neither hydration nor setExportPrefs", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked") },
      setItem: () => { throw new Error("blocked") },
      removeItem: () => { throw new Error("blocked") },
    })
    const { useEditorStore } = await import("./useEditorStore")
    expect(useEditorStore.getState().exportPrefs).toEqual({})
    expect(() => useEditorStore.getState().setExportPrefs(SAMPLE_PREFS)).not.toThrow()
    expect(useEditorStore.getState().exportPrefs).toEqual(SAMPLE_PREFS)
  })
})

describe("useEditorStore chord mode state", () => {
  it("typing a chord draft changes no score and adds no undo entry", async () => {
    const { useEditorStore } = await import("./useEditorStore")
    const scoreBefore = useEditorStore.getState().score
    const { setEditorState } = useEditorStore.getState()
    setEditorState({ mode: "chord", cursorPosition: { partId: "part-soprano", measureIndex: 0, noteIndex: 0 }, chordTickOffset: 0 })
    setEditorState({ chordDraft: "C" })
    setEditorState({ chordDraft: "Cm" })
    expect(useEditorStore.getState().editorState).toMatchObject({ mode: "chord", chordDraft: "Cm", chordTickOffset: 0 })
    expect(useEditorStore.getState().score).toBe(scoreBefore)
    expect(useEditorStore.temporal.getState().pastStates).toHaveLength(0)
  })

  it("leaving chord mode by any setEditorState clears the tick, the draft and the range anchor", async () => {
    const { useEditorStore } = await import("./useEditorStore")
    const { setEditorState } = useEditorStore.getState()
    const cursorPosition = { partId: "part-soprano", measureIndex: 2, noteIndex: 1 }
    setEditorState({ mode: "chord", cursorPosition, chordTickOffset: 27720, chordDraft: "G7", chordSelectionAnchor: { measureIndex: 1, tickOffset: 0 } })
    setEditorState({ mode: "select" })
    expect(useEditorStore.getState().editorState).toMatchObject({ mode: "select", chordTickOffset: null, chordDraft: "", chordSelectionAnchor: null, cursorPosition })
  })
})
