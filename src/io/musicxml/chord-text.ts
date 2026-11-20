// Chord text (free text, e.g. "F#m7b5/A") → MusicXML <harmony> parts.
//
// Only the root and the bass are parsed. The suffix between them is written verbatim
// to <kind text="…">, and mapped to the closest standard kind value (else "other").
// No leading note name (e.g. "N.C.") → kind "none", full text in `text`.

export interface ChordNoteName {
  step: "A" | "B" | "C" | "D" | "E" | "F" | "G"
  alter: number
}

export interface ParsedChord {
  root: ChordNoteName | null
  bass: ChordNoteName | null
  kindValue: string
  kindText: string
}

// Root of the "none" harmony: the schema requires one, the receiving app shows `text`.
export const PLACEHOLDER_ROOT: ChordNoteName = { step: "C", alter: 0 }

const NOTE_NAME_AT_START = /^([A-G])([#b♯♭]?)/
const BASS_AT_END = /\/([A-G])([#b♯♭]?)$/

// Suffix → standard kind value. Anything not listed becomes "other".
const KIND_BY_SUFFIX: Record<string, string> = {
  "": "major", maj: "major", M: "major",
  m: "minor", min: "minor", "-": "minor",
  "7": "dominant",
  maj7: "major-seventh", M7: "major-seventh", ma7: "major-seventh", "Δ": "major-seventh", "Δ7": "major-seventh",
  m7: "minor-seventh", min7: "minor-seventh", "-7": "minor-seventh",
  m7b5: "half-diminished", "ø": "half-diminished", "ø7": "half-diminished", min7b5: "half-diminished",
  dim: "diminished", "°": "diminished",
  dim7: "diminished-seventh", "°7": "diminished-seventh",
  aug: "augmented", "+": "augmented",
  "7#5": "augmented-seventh", "+7": "augmented-seventh",
  sus4: "suspended-fourth", sus: "suspended-fourth",
  sus2: "suspended-second",
  "6": "major-sixth", m6: "minor-sixth",
  "9": "dominant-ninth", maj9: "major-ninth", m9: "minor-ninth",
  "5": "power",
  add9: "major",
}

function toNoteName(letter: string, accidentalMark: string): ChordNoteName {
  const alter = accidentalMark === "#" || accidentalMark === "♯" ? 1 : accidentalMark === "b" || accidentalMark === "♭" ? -1 : 0
  return { step: letter as ChordNoteName["step"], alter }
}

export function parseChordText(text: string): ParsedChord {
  const trimmed = text.trim()
  const rootMatch = NOTE_NAME_AT_START.exec(trimmed)
  if (!rootMatch) {
    return { root: null, bass: null, kindValue: "none", kindText: trimmed }
  }
  const root = toNoteName(rootMatch[1], rootMatch[2])
  let rest = trimmed.slice(rootMatch[0].length)
  let bass: ChordNoteName | null = null
  const bassMatch = BASS_AT_END.exec(rest)
  if (bassMatch) {
    bass = toNoteName(bassMatch[1], bassMatch[2])
    rest = rest.slice(0, bassMatch.index)
  }
  return { root, bass, kindValue: KIND_BY_SUFFIX[rest] ?? "other", kindText: rest }
}
