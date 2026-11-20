import { describe, it, expect } from "vitest"
import { makeTestPart, makeTestScore } from "../test-helpers"
import { clearSyllables } from "./lyrics"
import { copySyllables, pasteSyllables } from "./clipboard-ops"
import { setClipboard, getClipboard, isLyricClipboard } from "../clipboard"
import type { Score } from "../types"

// Two parts, one 4/4 measure each (4 note slots per part), one verse on p1.
function makeScore(): Score {
  const p1 = makeTestPart("p1", "S", 1)
  const p2 = makeTestPart("p2", "A", 1)
  const ids = p1.measures[0].notes.map((n) => n.id)
  p1.lyricLines = [
    { verseNumber: 1, syllables: { [ids[0]]: { text: "la", connector: "hyphen" }, [ids[1]]: { text: "", connector: "extend" }, [ids[3]]: { text: "do", connector: "none" } } },
    { verseNumber: 2, syllables: { [ids[0]]: { text: "v2", connector: "none" } } },
  ]
  p2.lyricLines = [{ verseNumber: 1, syllables: {} }]
  return makeTestScore([p1, p2])
}

const idsOf = (score: Score, partId: string) => score.parts.find((p) => p.id === partId)!.measures[0].notes.map((n) => n.id)

describe("clearSyllables", () => {
  it("clears only the active verse, including connector-only markers, leaving notes alone", () => {
    const score = makeScore()
    const ids = idsOf(score, "p1")
    const result = clearSyllables(score, "p1", 0, [ids[0], ids[1], ids[2]])
    const verse1 = result.score.parts[0].lyricLines[0].syllables
    expect(verse1[ids[0]]).toBeUndefined()
    expect(verse1[ids[1]]).toBeUndefined()
    expect(verse1[ids[3]]?.text).toBe("do")
    expect(result.score.parts[0].lyricLines[1].syllables[ids[0]]?.text).toBe("v2")
    expect(result.score.parts[0].measures).toBe(score.parts[0].measures)
  })

  it("returns the same score when nothing in range has a syllable", () => {
    const score = makeScore()
    const ids = idsOf(score, "p1")
    expect(clearSyllables(score, "p1", 0, [ids[2]]).score).toBe(score)
  })
})

describe("copySyllables / pasteSyllables", () => {
  it("copies an empty hyphen/extend marker and gaps as null", () => {
    const score = makeScore()
    const ids = idsOf(score, "p1")
    const clip = copySyllables(score, "p1", 0, ids)
    expect(clip.kind).toBe("lyrics")
    expect(clip.entries).toEqual([
      { text: "la", connector: "hyphen" },
      { text: "", connector: "extend" },
      null,
      { text: "do", connector: "none" },
    ])
  })

  it("pastes cross-part 1:1, leaving notes unchanged", () => {
    const score = makeScore()
    const clip = copySyllables(score, "p1", 0, idsOf(score, "p1"))
    const result = pasteSyllables(score, { partId: "p2", measureIndex: 0, noteIndex: 0 }, 0, clip)
    const targetIds = idsOf(score, "p2")
    const syllables = result.score.parts[1].lyricLines[0].syllables
    expect(syllables[targetIds[0]]).toEqual({ text: "la", connector: "hyphen" })
    expect(syllables[targetIds[1]]).toEqual({ text: "", connector: "extend" })
    expect(syllables[targetIds[2]]).toBeUndefined()
    expect(syllables[targetIds[3]]).toEqual({ text: "do", connector: "none" })
    expect(result.score.parts[1].measures).toBe(score.parts[1].measures)
  })

  it("a gap (null entry) clears its target", () => {
    const score = makeScore()
    const ids = idsOf(score, "p1")
    const result = pasteSyllables(score, { partId: "p1", measureIndex: 0, noteIndex: 0 }, 1, { kind: "lyrics", entries: [null, { text: "x", connector: "none" }] })
    const verse2 = result.score.parts[0].lyricLines[1].syllables
    expect(verse2[ids[0]]).toBeUndefined()
    expect(verse2[ids[1]]).toEqual({ text: "x", connector: "none" })
  })

  it("past the part end writes only the slots that fit", () => {
    const score = makeScore()
    const ids = idsOf(score, "p2")
    const entries = Array.from({ length: 6 }, (_, i) => ({ text: `s${i}`, connector: "none" as const }))
    const result = pasteSyllables(score, { partId: "p2", measureIndex: 0, noteIndex: 2 }, 0, { kind: "lyrics", entries })
    const syllables = result.score.parts[1].lyricLines[0].syllables
    expect(Object.keys(syllables).sort()).toEqual([ids[2], ids[3]].sort())
    expect(syllables[ids[2]].text).toBe("s0")
    expect(syllables[ids[3]].text).toBe("s1")
    expect(result.newCursor).toEqual({ partId: "p2", measureIndex: 0, noteIndex: 3 })
  })
})

describe("single clipboard slot", () => {
  it("holds either kind; the latest copy replaces the earlier one", () => {
    const payload = { schemaVersion: 1 as const, sourcePartId: "p1", notes: [], slurs: [], annotations: [], lyrics: [], tickLength: 0 }
    setClipboard(payload)
    expect(getClipboard()).toBe(payload)
    expect(isLyricClipboard(getClipboard())).toBe(false)
    const lyricClip = { kind: "lyrics" as const, entries: [{ text: "a", connector: "none" as const }] }
    setClipboard(lyricClip)
    expect(getClipboard()).toBe(lyricClip)
    expect(isLyricClipboard(getClipboard())).toBe(true)
  })
})
