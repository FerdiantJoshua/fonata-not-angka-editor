# score-data-model — Delta Spec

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

`pageSize` and `showBarNumbers` were introduced in format version `1.1` and are optional on read: a score saved at version `1.0` omits them and SHALL take the defaults above.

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

## ADDED Requirements

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"1.1"`.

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
