# layout-control Specification

## Purpose
TBD - created by archiving change m7-layout-editing-conveniences. Update Purpose after archive.
## Requirements
### Requirement: Manual line break toggle
`toggleLineBreak(score, measureIndex)` SHALL insert `measureIndex` into the sorted `Score.lineBreaks` array when absent, and remove it when present (stored semantics unchanged: a stored index starts a new row). User-facing toggle surfaces (`Ctrl+Shift+Enter`, the context-menu item, and marker click) SHALL express "break after bar N": invoking the toggle with the cursor/target on measure `N` SHALL toggle stored index `N + 1`. Invoking the toggle on the LAST measure of the score SHALL be a silent no-op (there is no following bar to push to a new row). The previous "measure 0 is a no-op" rule is subsumed: under the new mapping no user gesture can produce stored index 0. The existing layout consumption of `Score.lineBreaks` by row packing is unchanged by this capability.

**Collapsed multi-rest blocks are an exception to the "after bar N" mapping.** When the toggle's target measure lies inside a collapsed multi-rest group, OR when the computed stored index `N + 1` would land inside one, the stored index SHALL instead be the group's **first** measure index (the group head) — meaning the block itself starts a new row (break **before** the block). Rationale: a stored index strictly inside a collapsed group is ill-formed — row packing already treats it as break-before-group while the marker rendered at the block's right edge, and after a later expand the interior index would break the row mid-former-block. Mapping to the group head makes the stored index, the marker position, and the reflow agree, and survives a later expand cleanly (the break then sits before the group's first bar).

#### Scenario: Toggle on

- **WHEN** the user presses `Ctrl+Shift+Enter` with the cursor in measure 6 and no break exists after it
- **THEN** `lineBreaks` gains `7` (kept sorted) and the layout reflows with measure 7 starting a new row while measure 6 ends the previous row

#### Scenario: Toggle off

- **WHEN** the user presses `Ctrl+Shift+Enter` on a measure that already has a forced break after it (stored index `N + 1` present)
- **THEN** the stored entry `N + 1` is removed and the layout reflows

#### Scenario: Last measure is a no-op

- **WHEN** the user presses `Ctrl+Shift+Enter` with the cursor in the score's final measure
- **THEN** `lineBreaks` is unchanged

#### Scenario: Toggle on a collapsed block breaks before the block

- **WHEN** measures 5–8 form a collapsed multi-rest block and the user presses `Ctrl+Shift+Enter` with the cursor on the block
- **THEN** `lineBreaks` gains `5` (the group head), the block starts a new row, and the `↵` marker renders at the block's start boundary (the right edge of measure 4's layout entry)

#### Scenario: Block-targeted toggle is symmetric

- **WHEN** the same block-targeted toggle gesture is invoked again
- **THEN** stored index `5` is removed and the block rejoins the previous row

#### Scenario: Block break survives expansion

- **WHEN** a collapsed block with a break stored at its group head is later expanded
- **THEN** the break still falls before the group's first bar — never in the middle of the formerly collapsed range

### Requirement: Line-break marker rendering
For each stored index `S` in `Score.lineBreaks`, the marker glyph (`↵`) SHALL render beside the RIGHT (closing) barline of the measure-layout entry containing measure `S − 1` — the bar the user marked, which ends its row. If measure `S − 1` lies inside a collapsed multi-rest block, the marker renders at the block's right edge. The marker's `data-hit` value SHALL carry the STORED index `S` so click-to-remove round-trips against storage unchanged. The marker remains a screen-only editing aid: it SHALL be excluded from print output (consistent with the cursor and active-part overlays) and SHALL reserve no layout space.

#### Scenario: Marker appears at the end of the marked bar

- **WHEN** `lineBreaks` contains stored index 7 (the user broke after bar 6)
- **THEN** a `↵` marker renders beside measure 6's right barline on screen, measure 7 starts the next row, and the marker does not appear in print mode

#### Scenario: Marker reserves no space

- **WHEN** a line break is toggled on or off
- **THEN** row heights and note positions are identical to the same layout without the marker (only the row split itself changes geometry)

### Requirement: Line-break marker click-to-remove
Clicking a rendered `↵` line-break marker SHALL immediately remove that marker's stored index from `Score.lineBreaks` (one undo step). No selection or confirmation step is involved; `Ctrl+Shift+Enter` remains the keyboard toggle.

#### Scenario: Click removes the break

- **WHEN** a manual line break exists after measure 11 (stored index 12) and the user clicks the `↵` marker at measure 11's right barline
- **THEN** measure 12 no longer starts a new row, the marker disappears, and `Ctrl+Z` restores the break

#### Scenario: Marker click does not move the cursor

- **WHEN** the user clicks a `↵` marker
- **THEN** the note cursor, selection, and editor mode are unchanged (the click is consumed by the marker region)

