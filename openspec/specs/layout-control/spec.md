# layout-control Specification

## Purpose
TBD - created by archiving change m7-layout-editing-conveniences. Update Purpose after archive.
## Requirements
### Requirement: Manual line break toggle
`toggleLineBreak(score, measureIndex)` SHALL insert `measureIndex` into the sorted `Score.lineBreaks` array when absent, and remove it when present. `Ctrl+Shift+Enter` SHALL invoke the toggle for the cursor's measure. A toggle targeting measure 0 SHALL be a no-op (a break before the first measure is meaningless). The existing layout consumption of `Score.lineBreaks` by row packing is unchanged by this capability.

#### Scenario: Toggle on
- **WHEN** the user presses `Ctrl+Shift+Enter` with the cursor in measure 6 and no break exists there
- **THEN** `lineBreaks` gains `6` (kept sorted) and the layout reflows with measure 6 starting a new row

#### Scenario: Toggle off
- **WHEN** the user presses `Ctrl+Shift+Enter` on a measure that already has a forced break
- **THEN** the entry is removed and the layout reflows

#### Scenario: First measure is a no-op
- **WHEN** the user presses `Ctrl+Shift+Enter` with the cursor in measure 0
- **THEN** `lineBreaks` is unchanged

### Requirement: Line-break marker rendering
Each measure listed in `Score.lineBreaks` SHALL display a small marker glyph (a return-arrow, e.g. `↵`) near the measure's start barline at the top of the row. The marker is a screen-only editing aid: it SHALL be excluded from print output (consistent with the cursor and active-part overlays) and SHALL reserve no layout space. Click-to-remove on the marker is deferred to M7.5 hit testing.

#### Scenario: Marker appears on forced-break measures
- **WHEN** `lineBreaks` contains measure 6
- **THEN** a `↵` marker renders at measure 6's start barline on screen and does not appear in print mode

#### Scenario: Marker reserves no space
- **WHEN** a line break is toggled on or off
- **THEN** row heights and note positions are identical to the same layout without the marker (only the row split itself changes geometry)

### Requirement: Line-break marker click-to-remove
Clicking a rendered `↵` line-break marker SHALL immediately remove that measure index from `Score.lineBreaks` (one undo step) — completing the M7.5 half of the marker interaction promised in product spec §3.13. No selection or confirmation step is involved; `Ctrl+Shift+Enter` remains the keyboard toggle.

#### Scenario: Click removes the break
- **WHEN** a manual line break exists before measure 12 and the user clicks its `↵` marker
- **THEN** measure 12 no longer starts a new row, the marker disappears, and `Ctrl+Z` restores the break

#### Scenario: Marker click does not move the cursor
- **WHEN** the user clicks a `↵` marker
- **THEN** the note cursor, selection, and editor mode are unchanged (the click is consumed by the marker region)

