# Spec Delta

## MODIFIED Requirements

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.6"`.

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

## ADDED Requirements

### Requirement: Key and meter changes carry an optional label style

A key change and a time signature change SHALL each accept two optional boolean fields, `italic` and `bold`, describing how that change's label is drawn. The fields SHALL be optional and SHALL stay absent when a file does not have them: loading and saving an older score SHALL NOT add them. Readers SHALL resolve an absent value through one shared rule with these defaults:

- key change: `italic` true, `bold` false
- time signature change: `italic` true, `bold` true

#### Scenario: Absent fields stay absent

- **WHEN** a score whose key change has no `italic` or `bold` is loaded and saved again
- **THEN** the saved key change still has neither field

#### Scenario: Defaults differ per kind

- **WHEN** a time signature change has no `bold` value
- **THEN** it resolves to bold, while a key change with no `bold` value resolves to not bold

#### Scenario: Stored values win

- **WHEN** a time signature change carries `bold: false`
- **THEN** it resolves to not bold
