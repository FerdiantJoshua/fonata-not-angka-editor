import { describe, it, expect, beforeEach, vi } from "vitest"
import { parseNotangka } from "@/src/io/notangka-file"
import { DEMO_SCORE } from "@/src/model/demo-score"

const LOCALSTORAGE_KEY = "not-angka-score-v1"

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
})
