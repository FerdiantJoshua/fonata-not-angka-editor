// Chord text formatting (§4.5 Pass 12). Pure. The stored text is never changed: this only decides how to draw it.
//
//   #                          -> sharp sign
//   b after a root letter A-G  -> flat sign   (Bb, Eb)
//   b before a digit           -> flat sign   (m7b5)
//   anything else              -> as typed    (the b in "sub" stays a b)
//
// Layout (slot width) and the chord pass (drawing) both call this, so width and glyphs can't drift.
// Same pattern as parseCue in cue-syntax.ts.

export type ChordTextRunKind = "plain" | "flat" | "sharp"

export interface ChordTextRun {
  text: string
  kind: ChordTextRunKind
}

export const FLAT_SIGN = "♭"
export const SHARP_SIGN = "♯"

function isRootLetter(char: string | undefined): boolean {
  return char !== undefined && char >= "A" && char <= "G"
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "0" && char <= "9"
}

export function formatChordText(text: string): ChordTextRun[] {
  const runs: ChordTextRun[] = []
  let pendingPlain = ""

  const flushPlain = () => {
    if (pendingPlain === "") return
    runs.push({ text: pendingPlain, kind: "plain" })
    pendingPlain = ""
  }

  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === "#") {
      flushPlain()
      runs.push({ text: SHARP_SIGN, kind: "sharp" })
    } else if (char === "b" && (isRootLetter(text[index - 1]) || isDigit(text[index + 1]))) {
      flushPlain()
      runs.push({ text: FLAT_SIGN, kind: "flat" })
    } else {
      pendingPlain += char
    }
  }
  flushPlain()
  return runs
}

// Width of a chord as drawn: the sum of its runs. `measureText` is the layout's own text measurer.
export function chordTextWidth(text: string, fontSize: number, measureText: (text: string, fontSize: number) => number): number {
  return formatChordText(text).reduce((width, run) => width + measureText(run.text, fontSize), 0)
}
