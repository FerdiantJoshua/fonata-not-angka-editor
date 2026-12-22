# Spec Delta

## MODIFIED Requirements

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.11"`.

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

#### Scenario: Change-label style fields are a MINOR bump

- **WHEN** the optional `italic` / `bold` fields on key changes and time signature changes are introduced
- **THEN** the version moves from `"3.5"` to `"3.6"` and no migration step is registered

#### Scenario: Split pitches are a MINOR bump

- **WHEN** the optional `Note.divisi` field is introduced
- **THEN** the version moves from `"3.6"` to `"3.7"` and no migration step is registered

#### Scenario: Chords and rehearsal marks are a MINOR bump

- **WHEN** `Score.chords`, `displaySettings.showChords` and the `"rehearsal"` annotation type are introduced
- **THEN** the version moves from `"3.7"` to `"3.8"` and no migration step is registered

#### Scenario: Mid-bar breaks are a MINOR bump

- **WHEN** the list of mid-bar breaks is introduced
- **THEN** the version moves from `"3.10"` to `"3.11"` and no migration step is registered
