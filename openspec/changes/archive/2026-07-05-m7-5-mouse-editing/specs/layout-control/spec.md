# Delta Spec: layout-control

## ADDED Requirements

### Requirement: Line-break marker click-to-remove
Clicking a rendered `↵` line-break marker SHALL immediately remove that measure index from `Score.lineBreaks` (one undo step) — completing the M7.5 half of the marker interaction promised in product spec §3.13. No selection or confirmation step is involved; `Ctrl+Shift+Enter` remains the keyboard toggle.

#### Scenario: Click removes the break
- **WHEN** a manual line break exists before measure 12 and the user clicks its `↵` marker
- **THEN** measure 12 no longer starts a new row, the marker disappears, and `Ctrl+Z` restores the break

#### Scenario: Marker click does not move the cursor
- **WHEN** the user clicks a `↵` marker
- **THEN** the note cursor, selection, and editor mode are unchanged (the click is consumed by the marker region)
