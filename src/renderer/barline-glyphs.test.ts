import { describe, it, expect } from "vitest"
import { resolveBoundaryGlyph, type GlyphPart, type BoundaryLeft, type BoundaryRight, type BoundaryPosition } from "./barline-glyphs"

const BARLINE_TYPES: BoundaryLeft["barlineEnd"][] = ["normal", "double", "final", "heavy", "double-heavy"]
const POSITIONS: BoundaryPosition[] = ["rowStart", "mid", "rowEnd"]

// Independent restatement of the resolution rules (spec: repeat-structure), used as the table's
// oracle so this test pins behaviour rather than mirroring the implementation's own branches 1:1.
function expectedGlyph(left: BoundaryLeft | null, right: BoundaryRight | null, position: BoundaryPosition): GlyphPart[] {
  const l = position === "rowStart" ? null : left
  const r = position === "rowEnd" ? null : right

  if (l?.repeatEnd && r?.repeatStart) {
    return [
      { kind: "dots", dx: -7.5 },
      { kind: "thin", dx: -4 },
      { kind: "thick", dx: 0 },
      { kind: "thin", dx: 4 },
      { kind: "dots", dx: 7.5 },
    ]
  }
  if (l?.repeatEnd) return [{ kind: "dots", dx: -7.5 }, { kind: "thin", dx: -4 }, { kind: "thick", dx: 0 }]
  if (r?.repeatStart) return [{ kind: "thick", dx: 0 }, { kind: "thin", dx: 4 }, { kind: "dots", dx: 7.5 }]
  if (l === null) return [{ kind: "thin", dx: 0 }]

  switch (l.barlineEnd) {
    case "normal": return [{ kind: "thin", dx: 0 }]
    case "double": return [{ kind: "thin", dx: -2 }, { kind: "thin", dx: 0 }]
    case "final": return [{ kind: "thin", dx: -4 }, { kind: "thick", dx: 0 }]
    case "heavy": return [{ kind: "thick", dx: 0 }]
    case "double-heavy": return [{ kind: "thick", dx: -2 }, { kind: "thick", dx: 0 }]
  }
}

describe("resolveBoundaryGlyph — full left x right x position matrix", () => {
  const cases: { left: BoundaryLeft | null; right: BoundaryRight | null; position: BoundaryPosition }[] = []

  for (const barlineEnd of BARLINE_TYPES) {
    for (const repeatEnd of [false, true]) {
      for (const repeatStart of [false, true]) {
        for (const position of POSITIONS) {
          cases.push({ left: { barlineEnd, repeatEnd }, right: { repeatStart }, position })
        }
      }
    }
  }
  // left present, right absent (score/row end with nothing following)
  for (const barlineEnd of BARLINE_TYPES) {
    for (const repeatEnd of [false, true]) {
      for (const position of POSITIONS) {
        cases.push({ left: { barlineEnd, repeatEnd }, right: null, position })
      }
    }
  }
  // left absent (score/row start with nothing preceding)
  for (const repeatStart of [false, true]) {
    for (const position of POSITIONS) {
      cases.push({ left: null, right: { repeatStart }, position })
    }
  }
  cases.push({ left: null, right: null, position: "rowStart" })

  it.each(cases)(
    "left=%j right=%j position=%s",
    ({ left, right, position }) => {
      expect(resolveBoundaryGlyph(left, right, position)).toEqual(expectedGlyph(left, right, position))
    },
  )
})

describe("resolveBoundaryGlyph — named scenarios", () => {
  it("a normal barline is a single thin line", () => {
    expect(resolveBoundaryGlyph({ barlineEnd: "normal", repeatEnd: false }, { repeatStart: false }, "mid")).toEqual([
      { kind: "thin", dx: 0 },
    ])
  })

  it("repeatEnd + repeatStart at the same boundary merges into one combined form, not two glyphs", () => {
    const glyph = resolveBoundaryGlyph({ barlineEnd: "double", repeatEnd: true }, { repeatStart: true }, "mid")
    expect(glyph).toEqual([
      { kind: "dots", dx: -7.5 },
      { kind: "thin", dx: -4 },
      { kind: "thick", dx: 0 },
      { kind: "thin", dx: 4 },
      { kind: "dots", dx: 7.5 },
    ])
  })

  it("a combined boundary split by a row break renders a close mark then, on the next row, an open mark", () => {
    const closeAtRowEnd = resolveBoundaryGlyph({ barlineEnd: "normal", repeatEnd: true }, { repeatStart: true }, "rowEnd")
    expect(closeAtRowEnd).toEqual([{ kind: "dots", dx: -7.5 }, { kind: "thin", dx: -4 }, { kind: "thick", dx: 0 }])

    const openAtRowStart = resolveBoundaryGlyph({ barlineEnd: "normal", repeatEnd: true }, { repeatStart: true }, "rowStart")
    expect(openAtRowStart).toEqual([{ kind: "thick", dx: 0 }, { kind: "thin", dx: 4 }, { kind: "dots", dx: 7.5 }])
  })

  it("repeatEnd supersedes barlineEnd rather than combining with it", () => {
    const glyph = resolveBoundaryGlyph({ barlineEnd: "double", repeatEnd: true }, { repeatStart: false }, "mid")
    expect(glyph).toEqual([{ kind: "dots", dx: -7.5 }, { kind: "thin", dx: -4 }, { kind: "thick", dx: 0 }])
  })

  it("a repeatStart at a row's first boundary replaces the plain opening line", () => {
    const glyph = resolveBoundaryGlyph({ barlineEnd: "final", repeatEnd: false }, { repeatStart: true }, "rowStart")
    expect(glyph).toEqual([{ kind: "thick", dx: 0 }, { kind: "thin", dx: 4 }, { kind: "dots", dx: 7.5 }])
  })

  it("no repeat marks and no left measure renders the plain opening line", () => {
    expect(resolveBoundaryGlyph(null, { repeatStart: false }, "rowStart")).toEqual([{ kind: "thin", dx: 0 }])
  })
})
