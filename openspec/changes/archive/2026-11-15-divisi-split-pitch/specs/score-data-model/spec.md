# Spec Delta

## MODIFIED Requirements

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.7"`.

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

## ADDED Requirements

### Requirement: Note carries optional split pitches

A `Note` SHALL accept an optional `divisi` field: an ordered list of one or two split pitches. Each split pitch has a `degree` (`1`–`7`), an `octave` and an `accidental` (or none). The first entry is voice line 2, the second is voice line 3. The field SHALL be absent, not an empty list, when a note has no split pitches. It SHALL be allowed only on a note of type `"note"`.

A split pitch has no duration, tuplet, tie or id of its own. It is not a separate `Note` and does not count in the bar's length.

#### Scenario: Unsplit notes have no field

- **WHEN** a new note is created
- **THEN** it has no `divisi` field

#### Scenario: Removing the last split pitch removes the field

- **WHEN** a note's only split pitch is removed
- **THEN** the note has no `divisi` field, not an empty list

#### Scenario: Bar length ignores split pitches

- **WHEN** a quarter note carries two split pitches
- **THEN** it counts as one quarter in the bar's length

### Requirement: Split pitches are distinct from Note.voice

`Note.divisi` and `Note.voice` SHALL be independent. Split pitches always share their note's rhythm. `Note.voice` stays reserved for sub-voices with their own rhythm, and adding a split pitch SHALL NOT change any note's `voice`.

#### Scenario: Voice stays 1

- **WHEN** a split pitch is added to a note with `voice: 1`
- **THEN** the note still has `voice: 1` and no note with `voice: 2` is created
