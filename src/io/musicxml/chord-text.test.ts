import { describe, it, expect } from "vitest"
import { DEMO_SCORE } from "@/src/model"
import { parseChordText } from "./chord-text"

describe("parseChordText", () => {
  it.each([
    ["C", { step: "C", alter: 0 }, null, "major", ""],
    ["Am", { step: "A", alter: 0 }, null, "minor", "m"],
    ["G7", { step: "G", alter: 0 }, null, "dominant", "7"],
    ["Cmaj7", { step: "C", alter: 0 }, null, "major-seventh", "maj7"],
    ["F#m7b5/A", { step: "F", alter: 1 }, { step: "A", alter: 0 }, "half-diminished", "m7b5"],
    ["Bbsus4", { step: "B", alter: -1 }, null, "suspended-fourth", "sus4"],
    ["D/F#", { step: "D", alter: 0 }, { step: "F", alter: 1 }, "major", ""],
    ["E♭m", { step: "E", alter: -1 }, null, "minor", "m"],
  ])("%s", (text, root, bass, kindValue, kindText) => {
    expect(parseChordText(text)).toEqual({ root, bass, kindValue, kindText })
  })

  it("N.C. has no root: kind none, full text kept", () => {
    expect(parseChordText("N.C.")).toEqual({ root: null, bass: null, kindValue: "none", kindText: "N.C." })
  })

  it("an unknown suffix becomes kind other, suffix kept", () => {
    expect(parseChordText("C13b9")).toMatchObject({ kindValue: "other", kindText: "13b9" })
  })

  it("6/9 is a suffix, not a bass note", () => {
    expect(parseChordText("C6/9")).toMatchObject({ bass: null, kindText: "6/9", kindValue: "other" })
  })

  it("parses every chord in the demo score without throwing", () => {
    expect(DEMO_SCORE.chords.length).toBeGreaterThan(0)
    for (const chord of DEMO_SCORE.chords) expect(() => parseChordText(chord.text)).not.toThrow()
  })
})
