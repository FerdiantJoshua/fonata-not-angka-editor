# Spec Delta

## ADDED Requirements

### Requirement: Hide-part-when-empty toggle

Each part's row in the voice panel's "More Options" (three-dot) menu SHALL offer a checkbox item, "Hide part when empty in row", placed next to "Hide empty verses per row".

- The checkbox reflects `Part.hideWhenEmpty` (see score-data-model).
- Toggling it flips that boolean for that part only, and is one undo step.
- A newly created part SHALL default to `false` (unchecked).

See the score-renderer spec for how the flag changes row layout.

#### Scenario: Turning the toggle on hides the part in its empty rows

- **WHEN** Alto contains only rests in row 3 and the user checks "Hide part when empty in row" on Alto
- **THEN** `Part.hideWhenEmpty` becomes `true` for Alto, and row 3 renders without an Alto band

#### Scenario: Turning the toggle off restores the part

- **WHEN** Alto has `hideWhenEmpty: true` and the user unchecks the toggle
- **THEN** Alto renders in every row again

#### Scenario: Toggle is one undo step

- **WHEN** the user checks the toggle and then presses `Ctrl+Z`
- **THEN** `Part.hideWhenEmpty` returns to `false` and the layout returns to its previous state

#### Scenario: New part defaults to unchecked

- **WHEN** the user adds a part
- **THEN** the new part has `hideWhenEmpty: false` and its checkbox is unchecked

### Requirement: Hide-part toggle has no availability guard

The "Hide part when empty in row" checkbox SHALL always be enabled. This holds even when its part is the only visible part, and even when every other visible part already has the flag on. Removing, reordering or eye-hiding a part SHALL NOT change any other part's `hideWhenEmpty` value.

The renderer's zero-part fallback (score-renderer spec) is what keeps every row printable. Keeping the flag off while editing is the user's responsibility.

#### Scenario: Toggle available on the sole visible part

- **WHEN** Soprano is the only visible part
- **THEN** Soprano's "Hide part when empty in row" checkbox is enabled and can be checked

#### Scenario: Removing a part leaves other flags untouched

- **WHEN** parts A and B are visible, A has `hideWhenEmpty: true`, and the user removes B
- **THEN** A keeps `hideWhenEmpty: true`

### Requirement: First-system setting control

The properties panel SHALL offer a checkbox, "Always show every part on the first system", next to "Show Bar Numbers". It reflects and toggles `displaySettings.showAllPartsOnFirstSystem` (see score-data-model). Each toggle SHALL be one undo step.

#### Scenario: Checking the setting shows every part on the first system

- **WHEN** Alto has `hideWhenEmpty: true`, Alto is empty in the first row, and the user checks "Always show every part on the first system"
- **THEN** the first row renders an Alto band, while later rows where Alto is empty still omit it

#### Scenario: Setting is unchecked by default

- **WHEN** a new score is created
- **THEN** the checkbox is unchecked
