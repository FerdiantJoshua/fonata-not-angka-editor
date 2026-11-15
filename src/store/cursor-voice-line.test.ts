import { describe, it, expect, beforeEach } from "vitest"
import { useEditorStore } from "./useEditorStore"
import { clampVoiceLine } from "@/src/model/mutations"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import type { Score, Note } from "@/src/model"

const pitch = (degree: 1 | 2 | 3 | 4 | 5 | 6 | 7) => ({ degree, octave: 0, accidental: null })

// Part "s" and "a": notes 0 and 1 are split (2 and 3 lines), note 2 is plain, note 3 is a rest.
function buildScore(): Score {
  const make = (id: string) => {
    const part = makeTestPart(id, id.toUpperCase(), 1)
    part.measures[0].notes = part.measures[0].notes.map((rest, i): Note => i === 3 ? rest : ({
      ...rest, type: "note", degree: 1, octave: 0,
      ...(i === 0 ? { divisi: [pitch(3)] } : i === 1 ? { divisi: [pitch(3), pitch(5)] } : {}),
    }))
    return part
  }
  return makeTestScore([make("s"), make("a")])
}

const at = (partId: string, noteIndex: number) => ({ partId, measureIndex: 0, noteIndex })

describe("clampVoiceLine", () => {
  const score = buildScore()
  it("allows the next empty line only when asked, up to 3", () => {
    expect(clampVoiceLine(score, at("s", 0), 2, false)).toBe(2)
    expect(clampVoiceLine(score, at("s", 0), 3, false)).toBe(2)
    expect(clampVoiceLine(score, at("s", 0), 3, true)).toBe(3)
    expect(clampVoiceLine(score, at("s", 1), 4, true)).toBe(3)
    expect(clampVoiceLine(score, at("s", 2), 3, true)).toBe(2)
  })
  it("gives 1 for a rest, a missing note and no cursor", () => {
    expect(clampVoiceLine(score, at("s", 3), 2, true)).toBe(1)
    expect(clampVoiceLine(score, at("s", 9), 2, true)).toBe(1)
    expect(clampVoiceLine(score, null, 2, true)).toBe(1)
  })
})

describe("cursorVoiceLine in the store", () => {
  const { getState } = useEditorStore
  beforeEach(() => {
    getState().setScore(buildScore())
    getState().setEditorState({ mode: "select", cursorPosition: at("s", 0), selection: null, cursorVoiceLine: 1 })
  })

  it("an explicit pick can land on the empty line, but not past it", () => {
    getState().setEditorState({ cursorVoiceLine: 3 })           // note 0 has 2 lines → line 3 is the empty one
    expect(getState().editorState.cursorVoiceLine).toBe(3)
    getState().setEditorState({ cursorPosition: at("s", 2) })   // plain note → only line 2 is empty
    getState().setEditorState({ cursorVoiceLine: 3 })
    expect(getState().editorState.cursorVoiceLine).toBe(2)
  })

  it("keeps line 2 across two split notes and falls back to 1 on an unsplit one", () => {
    getState().setEditorState({ cursorVoiceLine: 2 })
    getState().setEditorState({ cursorPosition: at("s", 1) })
    expect(getState().editorState.cursorVoiceLine).toBe(2)
    getState().setEditorState({ cursorPosition: at("s", 2) })
    expect(getState().editorState.cursorVoiceLine).toBe(1)
  })

  it("a rest gives line 1", () => {
    getState().setEditorState({ cursorVoiceLine: 2 })
    getState().setEditorState({ cursorPosition: at("s", 3) })
    expect(getState().editorState.cursorVoiceLine).toBe(1)
  })

  it.each([
    ["part change", { cursorPosition: at("a", 0) }],
    ["mode change", { mode: "input" as const }],
    ["range selection start", { selection: ["x", "y"] }],
    ["Escape / no cursor", { cursorPosition: null }],
  ])("resets to 1 on %s", (_label, patch) => {
    getState().setEditorState({ cursorVoiceLine: 2 })
    getState().setEditorState(patch)
    expect(getState().editorState.cursorVoiceLine).toBe(1)
  })
})
