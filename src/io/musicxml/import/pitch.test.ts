import { describe, it, expect } from "vitest"
import { computePitch, keyNameToFifths } from "../pitch"
import {
  diatonicNumber, dotRangeOf, dotsForDiatonic, importPitch, regimeForChoice, regimeFromFifths, type KeyRegime,
} from "./pitch"

const keyRegime = (name: string): KeyRegime => regimeForChoice(name, 0)

describe("Pitch becomes a scale degree", () => {
  it("tonic in the base octave", () => {
    const result = importPitch({ step: "E", alter: -1, octave: 4 }, keyRegime("Eb"), 4, 0)
    expect(result).toMatchObject({ degree: 1, octave: 0, accidental: null })
  })

  it("below the tonic", () => {
    const g = keyRegime("G")
    expect(importPitch({ step: "C", alter: 0, octave: 5 }, g, 4, 0)).toMatchObject({ degree: 4, octave: 0 })
    expect(importPitch({ step: "C", alter: 0, octave: 4 }, g, 4, 0)).toMatchObject({ degree: 4, octave: -1 })
  })

  it("applies the octave shift", () => {
    expect(importPitch({ step: "C", alter: 0, octave: 3 }, keyRegime("C"), 4, -1)).toMatchObject({ degree: 1, octave: 0 })
  })

  it("keeps an out-of-range octave as it is", () => {
    expect(importPitch({ step: "C", alter: 0, octave: 9 }, keyRegime("C"), 4, 0).octave).toBe(5)
  })
})

describe("Accidentals are set per note", () => {
  const c = keyRegime("C")
  it("raised fourth in C", () => {
    expect(importPitch({ step: "F", alter: 1, octave: 4 }, c, 4, 0)).toMatchObject({ degree: 4, accidental: "sharp" })
  })
  it("same sound, other spelling", () => {
    expect(importPitch({ step: "G", alter: -1, octave: 4 }, c, 4, 0)).toMatchObject({ degree: 5, accidental: "flat" })
  })
  it("a plain F after an F sharp is a plain 4", () => {
    expect(importPitch({ step: "F", alter: 0, octave: 4 }, c, 4, 0)).toMatchObject({ degree: 4, accidental: null })
  })
  it("a note in the key signature has no accidental", () => {
    expect(importPitch({ step: "B", alter: -1, octave: 4 }, keyRegime("F"), 4, 0)).toMatchObject({ degree: 4, accidental: null })
  })
  it("a natural against the key signature is a flat or sharp degree", () => {
    expect(importPitch({ step: "F", alter: 0, octave: 4 }, keyRegime("D"), 4, 0)).toMatchObject({ degree: 3, accidental: "flat" })
  })
})

describe("Alterations two steps from the key are respelled", () => {
  it("double flat in D", () => {
    const result = importPitch({ step: "B", alter: -2, octave: 4 }, keyRegime("D"), 4, 0)
    expect(result).toMatchObject({ degree: 5, accidental: null, respelled: true })
  })
  it("double sharp moves up a letter", () => {
    const result = importPitch({ step: "F", alter: 2, octave: 4 }, keyRegime("C"), 4, 0)
    expect(result).toMatchObject({ degree: 5, accidental: null, respelled: true })
  })
})

describe("Keys outside Fonata's key list", () => {
  it("C sharp major is stored as Db with the true tonic for the degrees", () => {
    const { regime, note } = regimeFromFifths(7)
    expect(regime.storedName).toBe("Db")
    expect(note).toBe("csharp-as-db")
    // C♯4 is the tonic; D♯4 is degree 2.
    expect(importPitch({ step: "C", alter: 1, octave: 4 }, regime, 4, 0)).toMatchObject({ degree: 1, accidental: null })
    expect(importPitch({ step: "D", alter: 1, octave: 4 }, regime, 4, 0)).toMatchObject({ degree: 2, accidental: null })
  })
  it("C flat major is stored as B", () => {
    const { regime, note } = regimeFromFifths(-7)
    expect(regime.storedName).toBe("B")
    expect(note).toBe("cflat-as-b")
  })
  it("a regime for the stored name keeps the file's true signature", () => {
    expect(regimeForChoice("Db", 7).fifths).toBe(7)
    expect(regimeForChoice("G", 7).fifths).toBe(1)
  })
  it("more than seven sharps or flats reads as C", () => {
    expect(regimeFromFifths(9)).toMatchObject({ regime: { fifths: 0, storedName: "C" }, note: "out-of-range" })
  })
})

describe("dot range hint", () => {
  it("matches importPitch for any note", () => {
    const regime = keyRegime("G")
    for (const octave of [2, 3, 4, 5]) {
      for (const step of ["C", "D", "E", "F", "G", "A", "B"] as const) {
        const written = { step, alter: step === "F" ? 1 : 0, octave }
        expect(dotsForDiatonic(diatonicNumber(written), regime, 4, -1)).toBe(importPitch(written, regime, 4, -1).octave)
      }
    }
  })
})

describe("round trip with the export formula", () => {
  const KEYS = ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db", "Gb"]
  it("computePitch then import gives back the input, in every key", () => {
    for (const keyName of KEYS) {
      const regime = regimeForChoice(keyName, keyNameToFifths(keyName))
      for (const degree of [1, 2, 3, 4, 5, 6, 7] as const) {
        for (const accidental of [null, "sharp", "flat"] as const) {
          for (let octave = -2; octave <= 2; octave++) {
            const written = computePitch({ degree, octave, accidental }, keyName, 4, 0)
            const back = importPitch(written, regime, 4, 0)
            expect({ degree: back.degree, octave: back.octave, accidental: back.accidental, key: keyName })
              .toEqual({ degree, octave, accidental, key: keyName })
          }
        }
      }
    }
  })

  it("also holds for C sharp major and C flat major (the two keys outside the list)", () => {
    for (const fifths of [7, -7]) {
      const { regime } = regimeFromFifths(fifths)
      // Build the written pitch by hand from the true tonic letter and signature.
      for (const degree of [1, 2, 3, 4, 5, 6, 7] as const) {
        const written = computePitch({ degree, octave: 0, accidental: null }, fifths === 7 ? "C#" : "Cb", 4, 0)
        expect(importPitch(written, regime, 4, 0).degree).toBe(degree)
      }
    }
  })
})

describe("dotRangeOf", () => {
  const c = keyRegime("C")
  const diatonic = (step: "C" | "D" | "E" | "F" | "G" | "A" | "B", octave: number) => diatonicNumber({ step, alter: 0, octave })

  it("shows a bass reaching two dots below at shift 0, one dot below at shift -1", () => {
    // Lowest E2: C-major tonic C4 is the base, so E2 is two octaves below (floor of -2.x).
    const sorted = [diatonic("E", 2), diatonic("C", 3), diatonic("G", 3)].sort((a, b) => a - b)
    expect(dotRangeOf(sorted, c, 4, 0, 4)?.lowest).toBe(-2)
    expect(dotRangeOf(sorted, c, 4, -1, 4)?.lowest).toBe(-1)
  })

  it("counts the notes beyond the limit on either side", () => {
    const sorted = [diatonic("C", -1), diatonic("C", 4), diatonic("C", 9), diatonic("D", 9)].sort((a, b) => a - b)
    const range = dotRangeOf(sorted, c, 4, 0, 4)!
    expect(range.beyondLimit).toBe(3)     // C-1 (-5), C9 (+5), D9 (+5)
  })

  it("has no range for a candidate without notes", () => {
    expect(dotRangeOf([], c, 4, 0, 4)).toBeNull()
  })
})
