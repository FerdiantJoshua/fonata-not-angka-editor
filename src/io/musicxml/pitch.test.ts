import { describe, it, expect } from "vitest"
import { computePitch, keySignatureAlter, tonicPitchLabel, AccidentalTracker, keyNameToFifths } from "./pitch"

const plain = (degree: 1 | 2 | 3 | 4 | 5 | 6 | 7, octave = 0) => ({ degree, octave, accidental: null })

describe("computePitch", () => {
  it("undotted 1 in Do = B is B4", () => {
    expect(computePitch(plain(1), "B", 4, 0)).toEqual({ step: "B", alter: 0, octave: 4 })
  })

  it("wraps past B: 4 in Do = G is C5", () => {
    expect(computePitch(plain(4), "G", 4, 0)).toMatchObject({ step: "C", octave: 5 })
  })

  it("lower-dotted 4 in Do = G is C4", () => {
    expect(computePitch(plain(4, -1), "G", 4, 0)).toMatchObject({ step: "C", octave: 4 })
  })

  it("part shift -1 moves 1 in Do = C to C3", () => {
    expect(computePitch(plain(1), "C", 4, -1)).toEqual({ step: "C", alter: 0, octave: 3 })
  })

  it("4 sharp in Do = F is B natural (alter 0)", () => {
    expect(computePitch({ degree: 4, octave: 0, accidental: "sharp" }, "F", 4, 0)).toMatchObject({ step: "B", alter: 0 })
  })

  it("7 sharp in Do = F# is E double sharp (alter 2)", () => {
    expect(computePitch({ degree: 7, octave: 0, accidental: "sharp" }, "F#", 4, 0)).toMatchObject({ step: "E", alter: 2 })
  })

  it("a natural sign changes nothing: 4 natural in Do = F is B flat", () => {
    expect(computePitch({ degree: 4, octave: 0, accidental: "natural" }, "F", 4, 0)).toMatchObject({ step: "B", alter: -1 })
  })

  it("covers all 15 signatures", () => {
    const expected = { Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7 }
    for (const [name, fifths] of Object.entries(expected)) expect(keyNameToFifths(name)).toBe(fifths)
    expect(keySignatureAlter(-7, "F")).toBe(-1)
    expect(keySignatureAlter(7, "B")).toBe(1)
  })
})

describe("tonicPitchLabel", () => {
  it("Do = Eb, base 4, shift -1 → Eb3", () => {
    expect(tonicPitchLabel("Eb", 4, -1)).toBe("Eb3")
  })
})

describe("AccidentalTracker", () => {
  const sharpF = { step: "F" as const, alter: 1, octave: 4 }
  const naturalF = { step: "F" as const, alter: 0, octave: 4 }

  it("sharp then plain prints sharp then natural", () => {
    const tracker = new AccidentalTracker(0)
    expect(tracker.mark(sharpF, false)).toBe("sharp")
    expect(tracker.mark(naturalF, false)).toBe("natural")
  })

  it("a scale note needs no mark", () => {
    const tracker = new AccidentalTracker(-1)
    expect(tracker.mark({ step: "B", alter: -1, octave: 4 }, false)).toBeNull()
  })

  it("marks reset at the barline (new tracker)", () => {
    const first = new AccidentalTracker(0)
    first.mark(sharpF, false)
    expect(new AccidentalTracker(0).mark(naturalF, false)).toBeNull()
  })

  it("a tie-stop prints nothing but updates the tracker", () => {
    const tracker = new AccidentalTracker(0)
    expect(tracker.mark(sharpF, true)).toBeNull()
    expect(tracker.mark(naturalF, false)).toBe("natural")
  })

  it("octaves are tracked separately", () => {
    const tracker = new AccidentalTracker(0)
    tracker.mark(sharpF, false)
    expect(tracker.mark({ step: "F", alter: 0, octave: 5 }, false)).toBeNull()
  })
})
