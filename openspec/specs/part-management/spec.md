# part-management Specification

## Purpose
TBD - created by archiving change m6-multi-voice. Update Purpose after archive.

## Requirements

### Requirement: Add voice — measure skeleton cloning

Adding a part SHALL create a new `Part` whose `measures` match the existing parts in count only. For every measure index, the new part's measure SHALL contain fresh rest-filled `notes` per the §3.1 pre-population rule (respecting each measure's expected length: its `partialLength` when set, else its effective time signature), with freshly generated note IDs.

The new part SHALL NOT copy `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, or `collapseGroupSize` from any existing part, because those attributes are no longer stored per part. They live once per measure index in `Score.measureProperties` (see score-data-model) and therefore apply to the new part automatically, with nothing to copy and nothing to keep in sync.

There is likewise no `index` to copy: a measure's index is its position in `Part.measures`.

#### Scenario: New part inherits a key change

- **WHEN** the score has a key change to Db at measure 9, and the user adds a voice
- **THEN** the key change still applies at measure 9 for every part including the new one, and no key change data was written during the add

#### Scenario: New part inherits barlines

- **WHEN** measure 7 ends with a `repeatClose` barline and the last measure ends with `final`, and the user adds a voice
- **THEN** those barlines render unchanged across the new part, read from `measureProperties[7]` and the last entry

#### Scenario: New part inherits collapsed blocks

- **WHEN** the score contains a collapsed 6-measure multi-rest block and the user adds a voice
- **THEN** the block remains collapsed and the new part is included in it, with no collapse flags written during the add

#### Scenario: New part's notes are fresh rests

- **WHEN** a voice is added to a 4/4 score whose existing parts contain music
- **THEN** every measure of the new part contains exactly 4 quarter rests with note IDs that appear nowhere else in the score

#### Scenario: New part follows a pickup
- **WHEN** a 4/4 score has bar 0 and the last bar at `partialLength: {2,4}`, and the user adds a voice
- **THEN** the new part's bar 0 and last bar each contain two quarter rests, every other bar four, and none is flagged

#### Scenario: Adding a part leaves measure properties untouched

- **WHEN** a voice is added to any score
- **THEN** `score.measureProperties` is unchanged, and its length still equals the new part's measure count

### Requirement: Add voice — naming defaults and no count cap

There SHALL be no upper limit on the number of parts. A newly added part SHALL be named with the first unused name from the ordered defaults `S`, `A`, `T`, `B`, `Dsc.` (compared against existing part names); when all five are taken, the name SHALL fall back to `V<n>` (n chosen to avoid collisions with existing names). The part's `color` SHALL use the matching voice color CSS variable when the name is one of S/A/T/B, else the primary color.

#### Scenario: Next unused SATB name

- **WHEN** the score has parts named S and A and the user adds a voice
- **THEN** the new part is named `T`

#### Scenario: Gap in the defaults is filled

- **WHEN** the score has parts named S, T, B and the user adds a voice
- **THEN** the new part is named `A`

#### Scenario: Sixth part and beyond

- **WHEN** the score already has S, A, T, B, Dsc. and the user adds a voice
- **THEN** the new part is named `V6`, and adding another yields `V7`

### Requirement: Voice color display and editing

The voice panel SHALL derive every color indicator (row left border, collapsed-view accent) from `Part.color` — never from a name-based lookup — so renamed and custom-colored parts display correctly. Each voice row SHALL offer a color swatch that opens a color picker; picking a color writes it to `Part.color`, which immediately drives the panel indicators and the active-voice highlight bar on the canvas.

Because `Part.color` may hold any CSS color (hex, or a `var(--voice-*)` reference whose value is an `oklch(...)` color), the picker's initial value SHALL be resolved to `#rrggbb` (e.g. via computed-style resolution plus canvas pixel readback); unresolvable values fall back to a neutral default.

#### Scenario: Picking a color updates the part

- **WHEN** the user picks `#9333ea` from the Alto row's color swatch
- **THEN** `Part.color` becomes `#9333ea`, the Alto row border uses it, and the active-voice highlight bar renders in it when Alto is active

#### Scenario: CSS-variable colors seed the picker

- **WHEN** a part's color is `var(--voice-soprano)` (an `oklch(...)` value)
- **THEN** the swatch opens the picker pre-set to the equivalent `#rrggbb` value

#### Scenario: Renamed part keeps its color

- **WHEN** a part named `S` with the soprano color is renamed to `Sopran 1`
- **THEN** its border and swatch still show the same color (no name-based fallback to a default)

### Requirement: Remove voice — reference cleanup

Removing a part SHALL also remove every `Slur` whose `partId` references the removed part and every `Annotation` whose `partId` references the removed part. System annotations (`partId: null`) SHALL be untouched. The last remaining part SHALL NOT be removable.

Editor state SHALL be repaired: if `cursorPosition.partId` or `activePart` referenced the removed part, they move to the nearest surviving visible part (same measure index, note index clamped); `selection` and `selectionAnchor` are cleared when they referenced the removed part.

#### Scenario: Slurs and annotations on the removed part are dropped

- **WHEN** the Alto part carries a slur and a `dynamic` annotation, and Alto is removed
- **THEN** that slur and that annotation no longer exist in `score.slurs` / `score.annotations`

#### Scenario: System annotations survive part removal

- **WHEN** a `partId: null` annotation exists and any part is removed
- **THEN** the annotation remains in `score.annotations`

#### Scenario: Cursor moves off the removed part

- **WHEN** the cursor sits on Tenor measure 3 note 2 and Tenor is removed
- **THEN** the cursor lands on a surviving part at measure 3 with the note index clamped to that measure's note count, and `activePart` matches

#### Scenario: Last part cannot be removed

- **WHEN** the score has exactly one part and the user invokes Remove
- **THEN** the score is unchanged

### Requirement: Part drag-and-drop reorder
The voice panel's grip handle SHALL support drag-and-drop reordering of parts:
- A new pure mutation `reorderParts(score, partId, toIndex)` SHALL splice `score.parts` only. Part IDs are stable, so `cursorPosition`, `selection`, `activePart`, slurs, annotations, and lyrics remain valid without repair.
- Layout consequences follow array order automatically: the first part carries the bar-number box and the system annotation band, and part bands stack in the new order on the next render.
- A drop indicator SHALL show the insertion position during the drag; dropping outside the list cancels.
- The reorder SHALL be one undo step.

#### Scenario: Drag Tenor above Alto
- **WHEN** the user drags the Tenor row's grip handle above Alto and drops it
- **THEN** `score.parts` order becomes S, T, A, B, every row re-renders with the new band order, and the cursor still points at the same note it did before

#### Scenario: Reorder moves the first-part adornments
- **WHEN** the user drags Alto to the top position
- **THEN** the bar-number box and system annotation band render above Alto's band in every row

#### Scenario: Cancelled drop
- **WHEN** the user drags a part row and releases outside the voice list
- **THEN** the part order is unchanged and no undo entry is created

### Requirement: Hide-empty-verses toggle
Each part's row in the voice panel's "More Options" (three-dot) menu SHALL offer a checkbox item — "Hide empty verses per row" — reflecting and toggling `Part.hideEmptyVerses` (see score-data-model spec). Toggling it SHALL flip the boolean via a pure mutation `toggleHideEmptyVerses(score, partId)` and be one undo step. See the score-renderer spec's per-part lyric bands requirement for how the flag changes row layout.

A newly created part (`addPart`) SHALL default to `hideEmptyVerses: false` (show all verses), matching the checkbox's unchecked state.

#### Scenario: Turning the toggle on hides an empty verse in a row
- **WHEN** Soprano has 2 verses, verse 2 is empty for the current row, and the user checks "Hide empty verses per row" on Soprano
- **THEN** `Part.hideEmptyVerses` becomes `true` and that row's rendering drops verse 2's line for Soprano (see score-renderer spec)

#### Scenario: Toggle state survives a save/reload round trip
- **WHEN** the user checks the toggle on a part and saves the score
- **THEN** the reloaded score's part has `hideEmptyVerses: true` (an explicit boolean, not `null`)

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
