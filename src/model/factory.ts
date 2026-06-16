import type { Measure, Note, Duration, BarlineType } from "./types"

let _idCounter = 0
function makeId(): string {
  return `n${Date.now().toString(36)}${(++_idCounter).toString(36)}`
}

function denominatorToDuration(denominator: number): { duration: Duration; multiplier: number } {
  switch (denominator) {
    case 2:  return { duration: "quarter", multiplier: 2 }  // half not valid outside tuplet
    case 4:  return { duration: "quarter", multiplier: 1 }
    case 8:  return { duration: "eighth",  multiplier: 1 }
    case 16: return { duration: "sixteenth", multiplier: 1 }
    case 32: return { duration: "thirtysecond", multiplier: 1 }
    default: return { duration: "quarter", multiplier: 1 }
  }
}

export function createMeasure(
  index: number,
  timeSignature: { numerator: number; denominator: number },
  barlineEnd: BarlineType = "normal",
): Measure {
  const { duration, multiplier } = denominatorToDuration(timeSignature.denominator)
  const count = timeSignature.numerator * multiplier

  const notes: Note[] = Array.from({ length: count }, () => ({
    id: makeId(),
    type: "rest" as const,
    degree: null,
    octave: 0,
    accidental: null,
    duration,
    voice: 1,
    tuplet: null,
    tied: false,
    articulations: [],
  }))

  return {
    index,
    notes,
    barlineEnd,
    timeSignatureChange: null,
    keyChange: null,
    collapsed: false,
    collapseGroupSize: null,
  }
}
