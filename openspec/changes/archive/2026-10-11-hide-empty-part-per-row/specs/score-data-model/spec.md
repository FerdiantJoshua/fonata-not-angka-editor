# Spec Delta

## ADDED Requirements

### Requirement: Part carries a hide-when-empty flag

`Part` SHALL carry `hideWhenEmpty: boolean`. When it is `true`, the renderer omits that part from any row where the part is empty (see score-renderer). When it is `false`, the part renders in every row, as before.

- It is a plain boolean, never `null`. There is no earlier rendering to preserve, so a missing value always means `false`.
- It is independent of `visible` and of `hideEmptyVerses`.

#### Scenario: New parts default to false

- **WHEN** a part is created by `addPart` or by a new score
- **THEN** its `hideWhenEmpty` is `false`

#### Scenario: Flag is independent of visibility

- **WHEN** a part has `visible: false` and `hideWhenEmpty: true`
- **THEN** the part is omitted everywhere because it is not visible, and its `hideWhenEmpty` value is preserved unchanged for when it is made visible again

## MODIFIED Requirements

### Requirement: ScoreDisplaySettings captures per-score print settings

`Score.displaySettings: ScoreDisplaySettings` SHALL exist and hold all settings that affect the printed/PDF layout of the score. It is persisted in the `.notangka` file.

Default values:
- `fontSize`: 16
- `lineSpacing`: 6
- `voiceRowHeight`: 32
- `voiceLabelWidth`: 28
- `margins`: `{ top: 15, right: 15, bottom: 15, left: 15 }` (in mm)
- `pageSize`: `"A4"` — one of `"A4" | "Letter" | "A3"`. Controls printed page geometry.
- `showBarNumbers`: `true` — when false, bar number boxes are omitted from both the on-screen score and printed output.
- `showAllPartsOnFirstSystem`: `false` — when true, the first system row shows every visible part, even parts whose `hideWhenEmpty` flag would hide them there (see score-renderer).

`pageSize` and `showBarNumbers` were introduced in format version `1.1` and are optional on read: a score saved at version `1.0` omits them and SHALL take the defaults above.

`showAllPartsOnFirstSystem` was introduced in format version `3.1` and is optional on read: a score saved at version `3.0` or earlier omits it and SHALL take the default above.

#### Scenario: Display settings persist with the file
- **WHEN** a score is saved to `.notangka` and reloaded
- **THEN** `displaySettings` values are preserved unchanged

#### Scenario: Zoom is NOT in the file
- **WHEN** a score file is inspected
- **THEN** there is no `zoom` field — zoom lives only in `UserViewState` in localStorage

#### Scenario: Version 1.0 scores take defaults for the new fields
- **WHEN** a score saved at format version `1.0` is loaded
- **THEN** `pageSize` is `"A4"` and `showBarNumbers` is `true`

#### Scenario: New print fields survive a round-trip
- **WHEN** a score with `pageSize: "A3"` and `showBarNumbers: false` is saved and reloaded
- **THEN** both values are preserved unchanged

#### Scenario: Version 3.0 scores take the first-system default
- **WHEN** a score saved at format version `3.0` is loaded
- **THEN** `showAllPartsOnFirstSystem` is `false`

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.1"`.

The `"MAJOR.MINOR"` convention (spec §3.18) SHALL have these enforceable consequences:

- A **MINOR** bump SHALL only ever add optional fields. A score at any older MINOR revision of the same MAJOR version SHALL load without a migration step, with newly added fields taking documented defaults.
- A **MAJOR** bump SHALL be reserved for a field being removed, renamed, or changed to an incompatible type, and SHALL require a registered migration step.
- Every score written by the application — to a file or to browser storage — SHALL carry this constant as its version.

#### Scenario: One source of truth for the version

- **WHEN** the format version is inspected anywhere in the application
- **THEN** it resolves to the single shared constant, not a literal repeated per call site

#### Scenario: Adding an optional field is a MINOR bump with no migration

- **WHEN** the format gains only new optional fields
- **THEN** the version's MINOR component increases and no migration step is registered for it

#### Scenario: Every written score carries the version

- **WHEN** a score is written to a file or to browser storage
- **THEN** its version field equals the current format version constant

#### Scenario: Part-hiding fields are a MINOR bump

- **WHEN** `Part.hideWhenEmpty` and `displaySettings.showAllPartsOnFirstSystem` are introduced
- **THEN** the version moves from `"3.0"` to `"3.1"` and no migration step is registered
