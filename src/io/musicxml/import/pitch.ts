// Written pitch → scale degree: the export formula (../pitch.ts) run backward.
//
//   degree   = letter steps from the tonic letter, + 1
//   octave   = written octave − base octave − shift − (1 when the letter is below the tonic's)
//   delta    = alter − the key signature's alter for that letter
//   accidental: +1 sharp, −1 flat, 0 none, ±2 → respell to the neighbouring letter first
//
// Tonic mode is never read here: the numerals are the same in Do and La.
import type { Accidental } from "@/src/model"
import { STEPS, keyNameToFifths, keySignatureAlter, tonicStep, type Step, type WrittenPitch } from "../pitch"

export interface KeyRegime {
  fifths: number         // the key signature that applies to the file's notes
  tonicLetter: Step      // letter of the tonic (C♯ major → C)
  storedName: string     // one of Fonata's 13 key names
}

// Tonic letter by <fifths>: walk the circle of fifths from F.
const CIRCLE_OF_FIFTHS: Step[] = ["F", "C", "G", "D", "A", "E", "B"]

const STORED_NAME_BY_FIFTHS: Record<number, string> = {
  [-6]: "Gb", [-5]: "Db", [-4]: "Ab", [-3]: "Eb", [-2]: "Bb", [-1]: "F",
  0: "C", 1: "G", 2: "D", 3: "A", 4: "E", 5: "B", 6: "F#",
  7: "Db",    // C♯ major — same numerals as Db
  [-7]: "B",  // C♭ major — same numerals as B
}

export const MAX_KEY_FIFTHS = 7

export type KeyNote = "csharp-as-db" | "cflat-as-b" | "out-of-range"

export interface RegimeFromFifths {
  regime: KeyRegime
  note: KeyNote | null
}

export function regimeFromFifths(fifths: number): RegimeFromFifths {
  if (!Number.isInteger(fifths) || Math.abs(fifths) > MAX_KEY_FIFTHS) {
    return { regime: { fifths: 0, tonicLetter: "C", storedName: "C" }, note: "out-of-range" }
  }
  const tonicLetter = CIRCLE_OF_FIFTHS[(((fifths + 1) % 7) + 7) % 7]
  const note = fifths === 7 ? "csharp-as-db" : fifths === -7 ? "cflat-as-b" : null
  return { regime: { fifths, tonicLetter, storedName: STORED_NAME_BY_FIFTHS[fifths] }, note }
}

// A key the user picked by name. A name the file's own key was stored as keeps the file's true
// signature (Db for C♯ major keeps seven sharps), so every note still gets its real degree.
export function regimeForChoice(keyName: string, fileFirstFifths: number): KeyRegime {
  const fromFile = regimeFromFifths(fileFirstFifths).regime
  if (fromFile.storedName === keyName) return fromFile
  return { fifths: keyNameToFifths(keyName), tonicLetter: tonicStep(keyName), storedName: keyName }
}

const SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export interface ImportedPitch {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  octave: number
  accidental: Accidental | null
  respelled: boolean
}

// Moves a pitch whose alter is two steps from the key to the neighbouring letter, same sound.
function respell(pitch: WrittenPitch, direction: 1 | -1): WrittenPitch {
  const absolute = pitch.octave * 12 + SEMITONES[pitch.step] + pitch.alter
  const index = STEPS.indexOf(pitch.step) + direction
  const step = STEPS[(index + 7) % 7]
  const octave = pitch.octave + (index < 0 ? -1 : index > 6 ? 1 : 0)
  return { step, octave, alter: absolute - (octave * 12 + SEMITONES[step]) }
}

export function importPitch(
  written: WrittenPitch,
  regime: KeyRegime,
  baseOctave: number,
  octaveShift: number,
): ImportedPitch {
  let pitch = written
  let respelled = false
  let delta = pitch.alter - keySignatureAlter(regime.fifths, pitch.step)
  for (let attempt = 0; attempt < 2 && Math.abs(delta) >= 2; attempt++) {
    pitch = respell(pitch, delta < 0 ? -1 : 1)
    respelled = true
    delta = pitch.alter - keySignatureAlter(regime.fifths, pitch.step)
  }
  const letterIndex = STEPS.indexOf(pitch.step)
  const tonicIndex = STEPS.indexOf(regime.tonicLetter)
  const wrapped = letterIndex < tonicIndex ? 1 : 0
  return {
    degree: (((letterIndex - tonicIndex + 7) % 7) + 1) as ImportedPitch["degree"],
    octave: pitch.octave - baseOctave - octaveShift - wrapped,
    accidental: delta > 0 ? "sharp" : delta < 0 ? "flat" : null,
    respelled,
  }
}

// Diatonic number of a written pitch: octave × 7 + letter. The scan keeps these sorted, so the
// dialog can show a candidate's dot range without rebuilding anything.
export function diatonicNumber(pitch: WrittenPitch): number {
  return pitch.octave * 7 + STEPS.indexOf(pitch.step)
}

// Octave dots a diatonic number gets for a regime, base octave and shift (monotonic in the number).
export function dotsForDiatonic(diatonic: number, regime: KeyRegime, baseOctave: number, octaveShift: number): number {
  return Math.floor((diatonic - STEPS.indexOf(regime.tonicLetter)) / 7) - baseOctave - octaveShift
}

export interface DotRange {
  lowest: number
  highest: number
  beyondLimit: number    // notes needing more than `limit` dots above or below
}

// Number of entries in a sorted array for which `isBefore` is true (it must be true for a prefix).
function prefixLength(sorted: number[], isBefore: (diatonic: number) => boolean): number {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (isBefore(sorted[middle])) low = middle + 1
    else high = middle
  }
  return low
}

// A candidate's dot range at the current key, base octave and shift, from its sorted diatonic
// numbers. Two binary searches count the notes past ±limit. null when it has no notes.
export function dotRangeOf(sortedDiatonic: number[], regime: KeyRegime, baseOctave: number, octaveShift: number, limit: number): DotRange | null {
  if (sortedDiatonic.length === 0) return null
  const dots = (diatonic: number) => dotsForDiatonic(diatonic, regime, baseOctave, octaveShift)
  const below = prefixLength(sortedDiatonic, (diatonic) => dots(diatonic) < -limit)
  const notAbove = prefixLength(sortedDiatonic, (diatonic) => dots(diatonic) <= limit)
  return {
    lowest: dots(sortedDiatonic[0]),
    highest: dots(sortedDiatonic[sortedDiatonic.length - 1]),
    beyondLimit: below + (sortedDiatonic.length - notAbove),
  }
}
