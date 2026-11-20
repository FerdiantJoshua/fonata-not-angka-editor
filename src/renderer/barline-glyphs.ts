// Pure boundary-glyph resolution table (§4.5 Pass 5, v31) — no DOM, fully unit-testable.
// A "boundary" is one of a row's N+1 positions (before the first measure, between each pair,
// after the last); resolveBoundaryGlyph turns the measures on either side into the parts a
// renderer draws there. See openspec/changes/repeat-system/design.md for the derivation.

export type BoundaryPosition = "rowStart" | "mid" | "rowEnd"

export type GlyphPart =
  | { kind: "thin"; dx: number }
  | { kind: "thick"; dx: number }
  | { kind: "dots"; dx: number } // sign of dx picks which side the pair of dots sits on

export interface BoundaryLeft {
  barlineEnd: "normal" | "double" | "final" | "heavy" | "double-heavy"
  repeatEnd: boolean
}

export interface BoundaryRight {
  repeatStart: boolean
}

const DOUBLE_BAR_GAP = 2 // px between the two thin lines of a double barline, or the two thick lines of a double-heavy one
const FINAL_BAR_THIN_OFFSET = 4 // px left offset of the thin line from the thick line in a final barline
// Standard repeat marks (v36): heavy bar outside, thin bar, dots facing the repeated music.
// Start ‖:  End :‖  Back to back they share one heavy bar: :|‖|:
const REPEAT_THIN_OFFSET_X = 4 // px from the heavy bar's centre to the thin bar
const REPEAT_DOT_OFFSET_X = 7.5 // px from the heavy bar's centre to the dots' centre

function resolveBarlineTypeGlyph(barlineEnd: BoundaryLeft["barlineEnd"]): GlyphPart[] {
  switch (barlineEnd) {
    case "normal":
      return [{ kind: "thin", dx: 0 }]
    case "double":
      return [{ kind: "thin", dx: -DOUBLE_BAR_GAP }, { kind: "thin", dx: 0 }]
    case "final":
      return [{ kind: "thin", dx: -FINAL_BAR_THIN_OFFSET }, { kind: "thick", dx: 0 }]
    case "heavy":
      return [{ kind: "thick", dx: 0 }]
    case "double-heavy":
      return [{ kind: "thick", dx: -DOUBLE_BAR_GAP }, { kind: "thick", dx: 0 }]
  }
}

// left/right are the true measures on either side of the boundary; position tells the
// resolver which side (if either) to ignore — rowEnd drops the right side (its repeatStart,
// if any, belongs to the following row's rowStart boundary instead), rowStart drops the left
// (its barlineEnd/repeatEnd was already drawn as the previous row's rowEnd boundary).
export function resolveBoundaryGlyph(
  left: BoundaryLeft | null,
  right: BoundaryRight | null,
  position: BoundaryPosition,
  isScoreStart = false,
): GlyphPart[] {
  const effectiveLeft = position === "rowStart" ? null : left
  const effectiveRight = position === "rowEnd" ? null : right

  const combined = effectiveLeft?.repeatEnd && effectiveRight?.repeatStart
  if (combined) {
    return [
      { kind: "dots", dx: -REPEAT_DOT_OFFSET_X },
      { kind: "thin", dx: -REPEAT_THIN_OFFSET_X },
      { kind: "thick", dx: 0 },
      { kind: "thin", dx: REPEAT_THIN_OFFSET_X },
      { kind: "dots", dx: REPEAT_DOT_OFFSET_X },
    ]
  }

  // A repeat mark supersedes barlineEnd at its own edge (spec: "A repeat mark supersedes the
  // measure's barline type without discarding it") — repeatEnd and repeatStart are each a
  // complete barline replacement at the boundary, never combined with an ordinary barlineEnd.
  if (effectiveLeft?.repeatEnd) {
    return [{ kind: "dots", dx: -REPEAT_DOT_OFFSET_X }, { kind: "thin", dx: -REPEAT_THIN_OFFSET_X }, { kind: "thick", dx: 0 }]
  }
  if (effectiveRight?.repeatStart) {
    return [{ kind: "thick", dx: 0 }, { kind: "thin", dx: REPEAT_THIN_OFFSET_X }, { kind: "dots", dx: REPEAT_DOT_OFFSET_X }]
  }

  if (effectiveLeft === null) {
    // Row-opening boundary with no repeatStart on the right: the plain opening line.
    // The very first boundary of the score is a mirrored final bar: heavy, then thin.
    if (isScoreStart) return [{ kind: "thick", dx: 0 }, { kind: "thin", dx: FINAL_BAR_THIN_OFFSET }]
    return [{ kind: "thin", dx: 0 }]
  }

  return resolveBarlineTypeGlyph(effectiveLeft.barlineEnd)
}
