## ADDED Requirements

### Requirement: Barline pass resolves measure boundaries, not measure right edges

The barline pass SHALL iterate the **boundaries** of a row rather than its measures. A row of *N*
measures has *N+1* boundaries: one leading the row and one trailing each measure.

Each boundary SHALL be resolved by a pure function of three inputs — the properties of the measure
on its left, the properties of the measure on its right, and the boundary's position in the row
(row-leading, interior, or row-trailing) — returning the glyph to draw. That function SHALL contain
no rendering framework dependency, so the full resolution table is testable directly.

This replaces per-measure right-edge drawing plus a separately hardcoded row-leading line. The
row-leading line SHALL become the row-leading boundary's resolved glyph, not a special case handled
outside the loop.

Boundary resolution is what makes a mark that depends on **both** neighbours expressible: a closing
repeat meeting an opening repeat, and the same pair split across a row break.

#### Scenario: Row-leading line comes from boundary resolution
- **WHEN** a row's first measure carries no repeat mark
- **THEN** a plain vertical line renders at the row's content start, produced by the row-leading boundary rather than by separate code

#### Scenario: Resolution depends on both neighbours
- **WHEN** an interior boundary has a closing repeat on its left and an opening repeat on its right
- **THEN** the resolved glyph reflects both, rather than the left measure's barline alone

#### Scenario: Resolution table is testable without rendering
- **WHEN** the boundary resolution function is called with each combination of left properties, right properties, and boundary position
- **THEN** it returns the expected glyph description without any canvas or DOM being involved

### Requirement: Barline glyphs claim no horizontal layout budget

Barline glyphs, including the combined back-to-back repeat form, SHALL NOT reserve horizontal space
in the layout engine. They SHALL render within the padding that already exists on either side of a
measure boundary.

The layout engine SHALL remain unaware of barline styles: measure widths are a function of note
content and padding only.

The widest glyph this change introduces fits inside the existing boundary padding, so introducing a
width budget would add a layout dependency without changing any rendered result.

#### Scenario: Combined repeat does not widen a measure
- **WHEN** a combined back-to-back repeat renders at the boundary between two measures
- **THEN** both measures have the same width they would have with a plain barline there

#### Scenario: Layout is independent of barline style
- **WHEN** a measure's `barlineEnd` changes between any two values
- **THEN** the computed layout is byte-identical

### Requirement: Volta render pass composed into the canvas

The canvas SHALL compose a volta pass that draws volta brackets from `Score.voltas` and the layout
plan, in the same pure props-in/SVG-out form as every other pass.

The pass SHALL draw one bracket segment per row a volta's range touches, splitting a range that
crosses a row or page boundary, and SHALL emit a hit target per segment resolving to that volta.

The repetition-count label SHALL NOT be drawn by this pass. It belongs to the barline pass, because
a repetition count is a property of the repeat mark and exists with no volta present. Both passes
SHALL position their output from the same volta-band value in the layout plan, so neither needs to
know about the other.

#### Scenario: Volta pass is pure
- **WHEN** the volta pass is given a layout plan and a score
- **THEN** it returns SVG elements and holds no internal state

#### Scenario: Count label is not a volta responsibility
- **WHEN** a score has a repeat with a repetition count and no voltas at all
- **THEN** the count label still renders, drawn by the barline pass

#### Scenario: Both passes agree on vertical placement
- **WHEN** a row carries both a volta bracket and a repetition-count label
- **THEN** both are positioned from the layout plan's volta band and do not overlap

### Requirement: Layout engine reserves a volta band

The layout engine SHALL reserve a volta band above the topmost part's content on each row, ordered
above any annotation band and vertically level with the bar-number box.

The band SHALL be reserved only on rows whose measure range is touched by at least one volta, in the
same way the key/meter label band is reserved only where a label exists.

The band SHALL reserve height for exactly one bracket. No stacking calculation is required, because
volta ranges cannot overlap and every bracket has the same shape.

The layout plan SHALL expose the band's position per row so the barline and volta passes can both
place output against it.

#### Scenario: Untouched row reserves nothing
- **WHEN** a row contains no measure covered by any volta
- **THEN** the row's height is identical to what it would be with no voltas in the score

#### Scenario: Band sits above the annotation band
- **WHEN** a row carries a volta and system annotations
- **THEN** the volta band's vertical position is above the annotation band's

#### Scenario: Band height is constant
- **WHEN** a row is touched by a volta
- **THEN** the reserved band height is the same regardless of how many voltas touch that row, since they cannot overlap
