import { describe, it, expect } from "vitest"
import { formatChordText, chordTextWidth, FLAT_SIGN, SHARP_SIGN } from "./chord-text"

const plain = (text: string) => ({ text, kind: "plain" as const })
const flat = { text: FLAT_SIGN, kind: "flat" as const }
const sharp = { text: SHARP_SIGN, kind: "sharp" as const }

describe("formatChordText", () => {
  it("Bbm7b5: flat after the root and flat before the digit", () => {
    expect(formatChordText("Bbm7b5")).toEqual([plain("B"), flat, plain("m7"), flat, plain("5")])
  })

  it("Csus4/Eb: only the final b becomes a flat", () => {
    expect(formatChordText("Csus4/Eb")).toEqual([plain("Csus4/E"), flat])
  })

  it("F#m7: # becomes a sharp", () => {
    expect(formatChordText("F#m7")).toEqual([plain("F"), sharp, plain("m7")])
  })

  it("plain text is one run, as typed", () => {
    expect(formatChordText("Cm7-5")).toEqual([plain("Cm7-5")])
    expect(formatChordText("N.C.")).toEqual([plain("N.C.")])
  })

  it("a b that follows a lowercase letter and precedes no digit stays a b", () => {
    expect(formatChordText("Gsub")).toEqual([plain("Gsub")])
  })

  it("empty text has no runs", () => {
    expect(formatChordText("")).toEqual([])
  })
})

describe("chordTextWidth", () => {
  it("sums the runs as drawn, not the typed characters", () => {
    const measure = (text: string, fontSize: number) => text.length * fontSize
    expect(chordTextWidth("Bbm7b5", 10, measure)).toBe(60)
    expect(chordTextWidth("", 10, measure)).toBe(0)
  })
})
