# Spec Delta

## ADDED Requirements

### Requirement: Files before 3.7 load with no split pitches

A score at format version `3.6` or earlier (same MAJOR) SHALL load with no migration step, because `3.7` only adds an optional field. Notes without `divisi` SHALL load as they are, with one voice line. Loading and saving such a score SHALL NOT add the field.

#### Scenario: A 3.6 file opens unchanged

- **WHEN** a file saved at version `3.6` is opened
- **THEN** it loads without a migration step, no note has split pitches, and it renders exactly as before

#### Scenario: Split pitches survive a round trip

- **WHEN** a score with a note carrying split pitches `3` and `1` is saved and reopened
- **THEN** both split pitches are preserved in order, with their octaves and accidentals, and the file's version is `3.7`

### Requirement: Split pitches are validated at the IO boundary

When present, `divisi` SHALL be validated on load: one or two entries, each with a `degree` from 1 to 7, an integer `octave`, and an `accidental` that is a known accidental or none. The field SHALL be accepted only on a note of type `"note"`. Anything else fails schema validation under the two-tier failure model.

#### Scenario: Too many split pitches

- **WHEN** a file has a note with three `divisi` entries
- **THEN** schema validation fails for that score

#### Scenario: Split pitch on a rest

- **WHEN** a file has a rest with a `divisi` field
- **THEN** schema validation fails for that score

#### Scenario: Invalid degree

- **WHEN** a file has a split pitch with `degree: 0`
- **THEN** schema validation fails for that score
