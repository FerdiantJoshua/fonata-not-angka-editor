// Modulation-cue marks (§3.11, §4.5). Pure. The value stays raw text; this only decides how to draw it.
//
//   5/  5\   sharp / flat stroke through the numeral
//   5.  5..  1–2 dots above
//   .5  ..5  1–2 dots below
//   .5/      marks combine (stroke and high dots in either order after the digit)
//
// Anything else stays literal text. Layout and renderer both call this, so band height and drawing agree.

export type CueStroke = "sharp" | "flat"

export type CueSegment =
  | { kind: "text"; text: string }
  | { kind: "numeral"; digit: string; dotsBelow: 0 | 1 | 2; dotsAbove: 0 | 1 | 2; stroke: CueStroke | null }

const MAX_CUE_DOTS = 2

function isCueDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "1" && char <= "7"
}

function countDotsFrom(value: string, start: number): number {
  let end = start
  while (value[end] === ".") end++
  return end - start
}

function clampDots(count: number): 0 | 1 | 2 {
  return Math.min(count, MAX_CUE_DOTS) as 0 | 1 | 2
}

export function parseCue(value: string): CueSegment[] {
  const segments: CueSegment[] = []
  let pendingText = ""

  const flushText = () => {
    if (pendingText === "") return
    segments.push({ kind: "text", text: pendingText })
    pendingText = ""
  }

  let index = 0
  while (index < value.length) {
    const char = value[index]

    // Dots below: a run of dots directly before a digit. Only the last two belong to the numeral.
    const dotRun = char === "." ? countDotsFrom(value, index) : 0
    const isBelowRun = dotRun > 0 && isCueDigit(value[index + dotRun])
    if (char !== "." && !isCueDigit(char)) {
      pendingText += char
      index++
      continue
    }
    if (char === "." && !isBelowRun) {
      pendingText += char
      index++
      continue
    }

    const dotsBelow = isBelowRun ? clampDots(dotRun) : 0
    if (isBelowRun) {
      pendingText += ".".repeat(dotRun - dotsBelow)
      index += dotRun
    }

    const digit = value[index]
    index++

    let stroke: CueStroke | null = null
    let dotsAbove: 0 | 1 | 2 = 0
    while (index < value.length) {
      const next = value[index]
      if (stroke === null && (next === "/" || next === "\\")) {
        stroke = next === "/" ? "sharp" : "flat"
        index++
      } else if (next === "." && dotsBelow === 0 && dotsAbove === 0) {
        dotsAbove = clampDots(countDotsFrom(value, index))
        index += dotsAbove
      } else {
        break
      }
    }

    if (stroke === null && dotsBelow === 0 && dotsAbove === 0) {
      pendingText += digit
      continue
    }
    flushText()
    segments.push({ kind: "numeral", digit, dotsBelow, dotsAbove, stroke })
  }

  flushText()
  return segments
}

export function cueHasDotsBelow(segments: CueSegment[]): boolean {
  return segments.some((segment) => segment.kind === "numeral" && segment.dotsBelow > 0)
}
