# layout-control — Delta Spec

## MODIFIED Requirements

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
