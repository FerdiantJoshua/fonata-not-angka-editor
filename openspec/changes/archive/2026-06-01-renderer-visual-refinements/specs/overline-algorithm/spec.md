## MODIFIED Requirements

### Requirement: Overline span endpoints use note centers
All overline lines (primary level 1 and secondary levels 2+) SHALL use note center x values as span endpoints, not slot boundaries.

- Primary overline left endpoint: `group[0].x` (center x of first note in group)
- Primary overline right endpoint: `group[last].x` (center x of last note in group)
- Secondary sub-span endpoints: same rule (`spanStart.x` to `spanLast.x`)
- Single-note secondary sub-span exception: extend by `±(spanNote.slotWidth / 2)` from the note center to avoid a zero-width segment

The previous rule (slot boundaries: `slotX` to `slotX + slotWidth`) is replaced.

The grouping logic in `formBeatGroups()` is unchanged and correct: non-tuplet notes group by beat boundary, tuplet notes group per tuplet run.

#### Scenario: Adjacent beat groups have a visible horizontal gap
- **WHEN** a 4/4 measure contains eight consecutive eighth notes
- **THEN** the primary overlines SHALL form four separate segments
- **THEN** each segment SHALL have a visible gap to its neighbor (gap ≈ `slotWidth / 2` on each side)
- **THEN** no two adjacent segments SHALL share an x-endpoint (i.e., right end of group N < left end of group N+1)

#### Scenario: Single-note secondary overline has non-zero width
- **WHEN** a secondary overline sub-span contains exactly one note (e.g., a lone sixteenth in a dotted-eighth + sixteenth pattern)
- **THEN** the secondary overline SHALL extend `slotWidth / 2` to the left and right of the note center
- **THEN** the rendered `<line>` SHALL have `x1 < x2`

#### Scenario: Tuplet bracket automatically aligns with overline
- **WHEN** a tuplet group is rendered
- **THEN** the tuplet bracket horizontal bar SHALL share the same x1 and x2 as the primary overline for that group (both use note centers — no bracket code change needed)

#### Scenario: Beat grouping logic is preserved
- **WHEN** `formBeatGroups()` processes a 4/4 measure with eight eighth notes
- **THEN** it SHALL produce exactly four groups of two notes each
- **WHEN** it processes a 6/8 measure with six eighth notes
- **THEN** it SHALL produce exactly two groups of three notes each
