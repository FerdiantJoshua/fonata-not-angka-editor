# score-renderer (delta)

## ADDED Requirements

### Requirement: Layout engine — collapsed-group pseudo-measure
`computeLayout` SHALL treat each collapsed group (per the multi-rest-collapse capability) as a single pseudo-measure of fixed width for row packing: it counts as one measure toward `measuresPerRow`, never splits across rows, and contributes no TickSlots for its hidden measures. `computeInvalidMeasures` SHALL skip collapsed measures. `LayoutPlan` SHALL expose enough geometry for the renderer to draw the block (x-extent per row, member measure range) — exact struct shape is an implementation choice, but consumers must not re-derive group membership from the score.

#### Scenario: Group counts once toward the row cap
- **WHEN** `measuresPerRow` is 4 and a row contains two normal measures and a 6-measure collapsed group
- **THEN** the row has capacity for one more measure

### Requirement: Collapsed multi-rest block render
The barline pass (or a dedicated helper within it) SHALL render each collapsed group as: normal barlines at both block edges, a thick horizontal bar spanning the block interior within every visible part's band, and the group's measure count above the first part's band. No note, overline, lyric, or annotation content renders inside the block.

#### Scenario: Block visual
- **WHEN** a 6-measure collapsed group renders
- **THEN** each visible part band shows one thick bar across the block and the numeral 6 appears above the top part's band

### Requirement: Line-break marker render
The barline pass SHALL render a `↵` marker near the start barline of each measure listed in `Score.lineBreaks`, at the top of the row, as a screen-only element excluded from print rendering and reserving no layout space.

#### Scenario: Marker excluded from print
- **WHEN** the score renders in print mode
- **THEN** no line-break markers appear, while barlines and content are unchanged
