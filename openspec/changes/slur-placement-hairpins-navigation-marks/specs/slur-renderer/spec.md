## MODIFIED Requirements

### Requirement: Single-row slur arc geometry

When both the start and end notes are on the same row, the arc SHALL be a single quadratic or cubic Bézier `<path>`:

- **Horizontal span — endpoints lean inward.** The arc SHALL start at the **right** edge of the
  start note's glyph and finish at the **left** edge of the end note's glyph, rather than at the two
  notes' centres. The arc therefore attaches beside the noteheads it joins instead of overlapping
  them. When the two notes are close enough that leaning would collapse or invert the span, the
  endpoints SHALL fall back to the note centres so the arc remains well-formed.
- **Direction.** `Slur.direction` SHALL be honoured. `"above"` bulges upward with the apex above the
  numerals; `"below"` bulges downward with the apex below them, and is the mirror of the above case.
- **Vertical placement — clearance is computed over the whole span.** The arc's baseline SHALL clear
  the tallest content under the slur's horizontal extent, evaluated across **every note in the
  span**, not only the two endpoints. For `"above"`, the baseline sits above the topmost overline,
  octave dot, or articulation of any spanned note; for `"below"`, it sits below the lowest such
  content. Sampling only the endpoints leaves a taller interior note protruding through the arc,
  because a dome's clearance is near-zero at its feet and greatest at its centre.
- **Arc shape:** the apex is offset from the baseline by an `arcHeight` that grows with the
  horizontal span of the arc (minimum 6px; grows linearly up to a cap), away from the notes in the
  direction the slur faces.
- **Stroke:** thin solid stroke (1px), no fill, same color as note numerals.

A `"below"` arc is not allotted reserved row height. It may overflow into the space beneath the
part, including a lyric band, in the same way an `"above"` arc already overflows upward. This is an
accepted limitation, not an oversight — see the removed band-reservation requirement below.

#### Scenario: Arc endpoints align to note centers

- **WHEN** a slur connects notes whose glyphs are centred at x-positions 100 and 250
- **THEN** each endpoint is derived from its own note's centre — 100 for the start, 250 for the end — offset inward by the lean, so the arc stays aligned to the two notes it joins rather than to their slots or to the measure

#### Scenario: Arc endpoints lean toward each other

- **WHEN** a slur connects notes whose glyphs are centred at x-positions 100 and 250
- **THEN** the arc's start x is to the right of 100 and its end x is to the left of 250, each offset toward the other by a fraction of the numeral width

#### Scenario: Very close notes fall back to centres

- **WHEN** two adjacent notes are close enough that leaning both endpoints inward would collapse or invert the arc's span
- **THEN** the endpoints revert to the note centres and the arc is still rendered as a well-formed dome

#### Scenario: Arc apex is above the above-stack content

- **WHEN** a slur spans notes that have two overlines above them
- **THEN** the arc apex y is above the topmost overline y, with a clearance gap

#### Scenario: A taller interior note raises the whole arc

- **WHEN** a slur's first and last notes have no overlines but a note in the middle of the span carries two
- **THEN** the arc's baseline is raised to clear the interior note's overlines, so no part of the arc crosses them

#### Scenario: Below-facing slur mirrors the above geometry

- **WHEN** a slur has `direction: "below"`
- **THEN** the arc is drawn beneath the notes, its apex below the baseline, clearing the lowest content of every spanned note including below-octave dots

### Requirement: Row-split arc geometry

When a slur's start and end notes are on different rows, the arc SHALL be split into two or more per-row segments:

- **Start-row segment:** an arc from the start note to the right content edge of the start row.
- **End-row segment:** an arc from the left content edge of the end row to the end note (a mirror shape).
- **Middle-row segments (3+ row spans, slurs only):** a shallow full-width arc spanning the row's left content edge to its right content edge.

Each segment SHALL honour the slur's `direction`. For an `"above"` slur the row-edge end of a
segment **rises** away from the notes; for a `"below"` slur it **descends**, mirroring the above
case. Interior-row segments likewise sit above or below the part's content according to direction.

Each segment's vertical placement is derived from the content it must clear on its own row. The
segments are rendered as individual `<path>` elements. Because a page break is structurally a row
break, each segment belongs to the page of the row it is drawn on.

#### Scenario: Slur crossing a row break produces two arc segments

- **WHEN** a slur's `startNoteId` is in row 0 and `endNoteId` is in row 1
- **THEN** `renderSlurs` produces two `<path>` elements — one clamped to row 0's right edge, one clamped to row 1's left edge

#### Scenario: Start-row arc terminates at the row content edge

- **WHEN** the start-row segment is rendered
- **THEN** its rightmost x-coordinate equals the right content edge of the start row (last measure's right edge minus right padding)

#### Scenario: Below-facing split slur descends at the row edge

- **WHEN** a slur with `direction: "below"` crosses a row break
- **THEN** the start-row segment's row-edge end is *lower* than its note-side end, mirroring the rise an above-facing slur would show

#### Scenario: Interior rows follow the slur direction

- **WHEN** a below-facing slur spans three or more rows
- **THEN** each interior row's full-width segment is drawn beneath that row's part content rather than above it

## REMOVED Requirements

### Requirement: Per-row slur band reservation in the layout pass

**Reason**: The reservation this requirement describes was never implemented, and the decision has
now been made not to implement it. The three constants it depended on (`SLUR_BAND_HEIGHT`,
`SLUR_CLEARANCE_GAP`, `ARC_STROKE_THICKNESS`) were declared but never read, and were deleted as dead
code during `print-pagination`. `RowLayout` has no `slurBandTop` field. Keeping a requirement that
describes behavior absent from the code — and that the current design deliberately rejects —
misleads anyone specifying against it, so it is removed rather than left to rot.

Slur arcs are instead allowed to overflow their row band, upward for `"above"` and downward for
`"below"`. This is recorded as an accepted limitation: a below-facing arc may overlap a lyric band
beneath its part. Reserving real row height remains possible as a later change, but it would alter
row heights and could reflow existing scores across page breaks, which this change deliberately
avoids.

**Migration**: No data migration is required — no stored field is affected. Consumers that expected
a `RowLayout.slurBandTop` value must instead derive an arc's vertical placement from the content it
spans, as specified by the single-row and row-split arc geometry requirements above. The product
specification's layout section must likewise drop its `slurBandTop` entry.
