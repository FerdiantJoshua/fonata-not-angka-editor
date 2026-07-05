import type { Measure, Note, Duration, BarlineType } from "../types"
import { makeRest } from "./note-factory"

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

  const notes: Note[] = Array.from({ length: count }, () => makeRest(duration))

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
