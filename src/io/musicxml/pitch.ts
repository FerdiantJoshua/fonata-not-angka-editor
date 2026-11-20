// Pitch for MusicXML export: scale degree → { step, alter, octave }, plus the staff
// accidental marks a Western reader expects.
//
// Not angka accidentals do NOT carry through a bar. Every note's alter is computed
// alone. The <accidental> marks are a separate, display-only layer (AccidentalTracker).
import type { Accidental } from "@/src/model"

export type Step = "C" | "D" | "E" | "F" | "G" | "A" | "B"

export const STEPS: Step[] = ["C", "D", "E", "F", "G", "A", "B"]   // letter index C = 0 … B = 6

export interface WrittenPitch {
  step: Step
  alter: number
  octave: number
}

const SHARP_ORDER: Step[] = ["F", "C", "G", "D", "A", "E", "B"]
const FLAT_ORDER: Step[] = ["B", "E", "A", "D", "G", "C", "F"]

// Major key name → <fifths>. All 15 signatures, so a key change to C#/Cb works too.
const MAJOR_KEY_FIFTHS: Record<string, number> = {
  Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1,
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
}

// Fonata stores the MAJOR key name even in La mode, so one table serves both modes.
export function keyNameToFifths(keyName: string): number {
  return MAJOR_KEY_FIFTHS[keyName] ?? 0
}

export function tonicStep(keyName: string): Step {
  const letter = keyName.charAt(0).toUpperCase()
  return (STEPS as string[]).includes(letter) ? (letter as Step) : "C"
}

// The key signature's alteration of one step: +1, -1 or 0.
export function keySignatureAlter(fifths: number, step: Step): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(step) ? -1 : 0
  return 0
}

const ACCIDENTAL_OFFSET: Record<Accidental, number> = { sharp: 1, flat: -1, natural: 0 }

export interface PitchInput {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  octave: number
  accidental: Accidental | null
}

// Degree + octave dots + accidental → written pitch.
// octave = baseOctave + partShift + dots, +1 once the letters wrap past B.
export function computePitch(
  input: PitchInput,
  keyName: string,
  baseOctave: number,
  octaveShift: number,
): WrittenPitch {
  const fifths = keyNameToFifths(keyName)
  const letterIndex = STEPS.indexOf(tonicStep(keyName)) + input.degree - 1
  const step = STEPS[letterIndex % STEPS.length]
  const wraps = Math.floor(letterIndex / STEPS.length)
  return {
    step,
    alter: keySignatureAlter(fifths, step) + (input.accidental ? ACCIDENTAL_OFFSET[input.accidental] : 0),
    octave: baseOctave + octaveShift + input.octave + wraps,
  }
}

// "Eb3" — where an undotted 1 lands. Used by the export dialog's hint.
export function tonicPitchLabel(keyName: string, baseOctave: number, octaveShift: number): string {
  const pitch = computePitch({ degree: 1, octave: 0, accidental: null }, keyName, baseOctave, octaveShift)
  const alterText = pitch.alter === 1 ? "#" : pitch.alter === -1 ? "b" : ""
  return `${pitch.step}${alterText}${pitch.octave}`
}

const ACCIDENTAL_NAMES: Record<number, string> = {
  [-2]: "flat-flat", [-1]: "flat", 0: "natural", 1: "sharp", 2: "double-sharp",
}

export function accidentalName(alter: number): string | null {
  return ACCIDENTAL_NAMES[alter] ?? null
}

// Per-bar staff accidental tracker.
// - Seeded from the key signature; keyed by step + octave.
// - Make a new one at every barline.
// - A tie-stop note prints nothing but still updates the tracker.
export class AccidentalTracker {
  private readonly fifths: number
  private readonly inForce = new Map<string, number>()

  constructor(fifths: number) {
    this.fifths = fifths
  }

  // Returns the <accidental> name to print, or null.
  mark(pitch: WrittenPitch, isTieStop: boolean): string | null {
    const slot = `${pitch.step}${pitch.octave}`
    const current = this.inForce.get(slot) ?? keySignatureAlter(this.fifths, pitch.step)
    this.inForce.set(slot, pitch.alter)
    if (isTieStop || pitch.alter === current) return null
    return accidentalName(pitch.alter)
  }
}
