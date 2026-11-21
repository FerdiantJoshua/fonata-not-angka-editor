import { describe, it, expect } from "vitest"
import { readMusicXmlPrefs, withMusicXmlPrefs, partPrefsFor, sameMusicXmlPrefs } from "./prefs"

describe("readMusicXmlPrefs", () => {
  it("returns defaults when the entry is missing", () => {
    expect(readMusicXmlPrefs({})).toEqual({ baseOctave: 4, format: "mxl" as const, parts: {} })
  })

  it("keeps a valid entry unchanged", () => {
    const value = { baseOctave: 3, format: "mxl" as const, parts: { b: { octaveShift: -1, clef: "bass" as const } } }
    expect(readMusicXmlPrefs({ musicxml: value })).toEqual(value)
  })

  it("replaces a malformed baseOctave and keeps the rest", () => {
    const result = readMusicXmlPrefs({ musicxml: { baseOctave: "high", parts: { b: { octaveShift: -1, clef: "bass" } } } })
    expect(result.baseOctave).toBe(4)
    expect(result.parts.b).toEqual({ octaveShift: -1, clef: "bass" })
  })

  it("replaces an out-of-range or fractional shift with 0", () => {
    const result = readMusicXmlPrefs({ musicxml: { parts: { a: { octaveShift: 5, clef: "treble" }, b: { octaveShift: 0.5, clef: "treble" } } } })
    expect(result.parts.a.octaveShift).toBe(0)
    expect(result.parts.b.octaveShift).toBe(0)
  })

  it("replaces an unknown clef by the shift's sign", () => {
    const result = readMusicXmlPrefs({ musicxml: { parts: { a: { octaveShift: -1, clef: "alto" }, b: { octaveShift: 1, clef: 3 } } } })
    expect(result.parts.a.clef).toBe("bass")
    expect(result.parts.b.clef).toBe("treble")
  })

  it("survives non-object entries", () => {
    expect(readMusicXmlPrefs({ musicxml: "x" })).toEqual({ baseOctave: 4, format: "mxl" as const, parts: {} })
    expect(readMusicXmlPrefs({ musicxml: { parts: [] } })).toEqual({ baseOctave: 4, format: "mxl" as const, parts: {} })
  })

  it("reads a missing or unknown format as mxl, keeps musicxml", () => {
    expect(readMusicXmlPrefs({ musicxml: { baseOctave: 3 } }).format).toBe("mxl")
    expect(readMusicXmlPrefs({ musicxml: { format: "zip" } }).format).toBe("mxl")
    expect(readMusicXmlPrefs({ musicxml: { format: "musicxml" } }).format).toBe("musicxml")
  })

  it("keeps stale part ids in the read result", () => {
    const result = readMusicXmlPrefs({ musicxml: { parts: { gone: { octaveShift: 1, clef: "treble" } } } })
    expect(Object.keys(result.parts)).toEqual(["gone"])
  })
})

describe("partPrefsFor", () => {
  it("gives a part without an entry shift 0 and Treble", () => {
    expect(partPrefsFor({ baseOctave: 4, format: "mxl" as const, parts: {} }, "new")).toEqual({ octaveShift: 0, clef: "treble" })
  })
})

describe("withMusicXmlPrefs", () => {
  it("keeps other exportPrefs keys", () => {
    const next = withMusicXmlPrefs({ foo: "bar" }, { baseOctave: 4, format: "mxl" as const, parts: {} })
    expect(next).toEqual({ foo: "bar", musicxml: { baseOctave: 4, format: "mxl" as const, parts: {} } })
  })
})

describe("sameMusicXmlPrefs", () => {
  const stored = { baseOctave: 4, format: "mxl" as const, parts: {} }

  it("explicit defaults equal a missing entry", () => {
    const filled = { baseOctave: 4, format: "mxl" as const, parts: { a: { octaveShift: 0, clef: "treble" as const } } }
    expect(sameMusicXmlPrefs(stored, filled, ["a"])).toBe(true)
  })

  it("a changed shift, clef or base octave is a change", () => {
    expect(sameMusicXmlPrefs(stored, { baseOctave: 4, format: "mxl" as const, parts: { a: { octaveShift: -1, clef: "treble" } } }, ["a"])).toBe(false)
    expect(sameMusicXmlPrefs(stored, { baseOctave: 4, format: "mxl" as const, parts: { a: { octaveShift: 0, clef: "bass" } } }, ["a"])).toBe(false)
    expect(sameMusicXmlPrefs(stored, { baseOctave: 3, format: "mxl" as const, parts: {} }, ["a"])).toBe(false)
  })

  it("a changed format alone is a change", () => {
    expect(sameMusicXmlPrefs(stored, { ...stored, format: "musicxml" }, ["a"])).toBe(false)
  })

  it("ignores stale part ids", () => {
    expect(sameMusicXmlPrefs(stored, { baseOctave: 4, format: "mxl" as const, parts: { gone: { octaveShift: 2, clef: "bass" } } }, ["a"])).toBe(true)
  })
})
