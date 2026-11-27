// Inline SVG icons for music symbols in the editor UI (toolbar, properties panel).
// Not Unicode glyphs: the Musical Symbols block (U+1D100–1D1FF) has almost no coverage in
// macOS system fonts, and the combined half/32nd-note sequences break even where the base
// glyph exists. Same reason the tie button is an SVG. Colors follow currentColor.
import type { Duration } from "@/src/model"

const ICON_WIDTH = 16
const ICON_HEIGHT = 20
const STROKE_WIDTH = 1.3

// Notehead: tilted ellipse sitting near the bottom of the icon.
const HEAD_CENTER_X = 6
const HEAD_CENTER_Y = 15.5
const HEAD_RADIUS_X = 3.6
const HEAD_RADIUS_Y = 2.6
const HEAD_TILT_DEGREES = -20

// Stem rises from the notehead's right edge.
const STEM_X = 9.1
const STEM_BOTTOM_Y = 15
const STEM_TOP_Y = 1.5
const FLAG_SPACING = 3.4

// How many flags each duration carries (whole/half/quarter have none).
const FLAG_COUNT: Record<Duration, number> = {
  whole: 0, half: 0, quarter: 0, eighth: 1, sixteenth: 2, thirtysecond: 3,
}

export function DurationIcon({ duration }: { duration: Duration }) {
  if (duration === "whole") {
    return (
      <svg width={ICON_WIDTH} height={ICON_HEIGHT} viewBox={`0 0 ${ICON_WIDTH} ${ICON_HEIGHT}`} aria-hidden="true">
        <ellipse cx={8} cy={HEAD_CENTER_Y - 2} rx={4.8} ry={3} fill="none" stroke="currentColor" strokeWidth={1.8} />
      </svg>
    )
  }

  const isHollow = duration === "half"
  const flagCount = FLAG_COUNT[duration]

  return (
    <svg width={ICON_WIDTH} height={ICON_HEIGHT} viewBox={`0 0 ${ICON_WIDTH} ${ICON_HEIGHT}`} aria-hidden="true">
      <ellipse
        cx={HEAD_CENTER_X} cy={HEAD_CENTER_Y} rx={HEAD_RADIUS_X} ry={HEAD_RADIUS_Y}
        transform={`rotate(${HEAD_TILT_DEGREES} ${HEAD_CENTER_X} ${HEAD_CENTER_Y})`}
        fill={isHollow ? "none" : "currentColor"}
        stroke="currentColor" strokeWidth={isHollow ? STROKE_WIDTH : 0}
      />
      <line x1={STEM_X} x2={STEM_X} y1={STEM_BOTTOM_Y} y2={STEM_TOP_Y} stroke="currentColor" strokeWidth={STROKE_WIDTH} strokeLinecap="round" />
      {Array.from({ length: flagCount }, (_, i) => {
        const flagTopY = STEM_TOP_Y + i * FLAG_SPACING
        return (
          <path
            key={i}
            d={`M${STEM_X} ${flagTopY} c0.4 2.2 4.4 2.8 4 6.2`}
            fill="none" stroke="currentColor" strokeWidth={STROKE_WIDTH} strokeLinecap="round"
          />
        )
      })}
    </svg>
  )
}

export function FermataIcon() {
  return (
    <svg width={16} height={12} viewBox="0 0 16 12" aria-hidden="true">
      <path d="M2 10 A6 6 0 0 1 14 10" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={8} cy={8.6} r={1.3} fill="currentColor" />
    </svg>
  )
}
