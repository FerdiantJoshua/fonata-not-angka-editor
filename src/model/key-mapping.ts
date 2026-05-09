import type { KeySignature } from "./types"

// Bidirectional mapping: KeySignature ↔ major tonic display name.
// 13 entries covering all common keys.

type KSKey = `${string}/${number}`

function ksKey(ks: KeySignature): KSKey {
  return `${ks.type ?? "null"}/${ks.value}`
}

export const KEY_SIGNATURE_TO_NAME: Record<KSKey, string> = {
  "null/0": "C",
  "fifths/1": "G",
  "fifths/2": "D",
  "fifths/3": "A",
  "fifths/4": "E",
  "fifths/5": "B",
  "fifths/6": "F#",
  "fourths/1": "F",
  "fourths/2": "Bb",
  "fourths/3": "Eb",
  "fourths/4": "Ab",
  "fourths/5": "Db",
  "fourths/6": "Gb",
}

export const NAME_TO_KEY_SIGNATURE: Record<string, KeySignature> = {
  C:  { type: null,      value: 0 },
  G:  { type: "fifths",  value: 1 },
  D:  { type: "fifths",  value: 2 },
  A:  { type: "fifths",  value: 3 },
  E:  { type: "fifths",  value: 4 },
  B:  { type: "fifths",  value: 5 },
  "F#": { type: "fifths",  value: 6 },
  F:  { type: "fourths", value: 1 },
  Bb: { type: "fourths", value: 2 },
  Eb: { type: "fourths", value: 3 },
  Ab: { type: "fourths", value: 4 },
  Db: { type: "fourths", value: 5 },
  Gb: { type: "fourths", value: 6 },
}

export function keySignatureToName(ks: KeySignature): string {
  const name = KEY_SIGNATURE_TO_NAME[ksKey(ks)]
  if (!name) throw new Error(`Unknown KeySignature: type=${ks.type}, value=${ks.value}`)
  return name
}

export function nameToKeySignature(name: string): KeySignature {
  const ks = NAME_TO_KEY_SIGNATURE[name]
  if (!ks) throw new Error(`Unknown key name: ${name}`)
  return ks
}

// Relative minor tonic names (major tonic → natural minor tonic, same key signature).
// Used for "La = <minor>" header format.
const RELATIVE_MINOR: Record<string, string> = {
  C: "A", G: "E", D: "B", A: "F#", E: "C#", B: "G#", "F#": "D#",
  F: "D", Bb: "G", Eb: "C", Ab: "F", Db: "Bb", Gb: "Eb",
}

export function relativeMinorName(majorName: string): string {
  return RELATIVE_MINOR[majorName] ?? majorName
}
