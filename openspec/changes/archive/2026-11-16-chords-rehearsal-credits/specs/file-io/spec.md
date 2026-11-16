# Spec Delta

## ADDED Requirements

### Requirement: Files before 3.8 load with no chords and chords shown

A score at format version `3.7` or earlier (same MAJOR) SHALL load with no migration step, because `3.8` only adds optional fields and a new annotation type. A missing `chords` field SHALL load as an empty list, and a missing `displaySettings.showChords` SHALL load as `true`. The arranger text SHALL load unchanged: no `Arr. ` prefix is added to it.

#### Scenario: A 3.7 file opens unchanged

- **WHEN** a file saved at version `3.7` is opened
- **THEN** it loads without a migration step, has no chords, shows chords when they are added, and its notes and annotations render as before

#### Scenario: Arranger text is not rewritten

- **WHEN** a 3.7 file with the arranger `Jane` is opened and saved again
- **THEN** the saved arranger text is still `Jane`

#### Scenario: Chords and rehearsal marks survive a round trip

- **WHEN** a score with two chords and a rehearsal mark `A` is saved and reopened
- **THEN** both chords keep their measure, tick and text, the mark keeps its measure and text, and the file's version is `3.8`

### Requirement: Chords and rehearsal marks are validated at the IO boundary

On load, each chord SHALL have a string id, a `measureIndex` within the score's measure count, a non-negative integer `tickOffset`, and non-empty `text`. No two chords SHALL share a `measureIndex` and `tickOffset`. Each `"rehearsal"` annotation SHALL have `partId`, `noteId` and `endNoteId` all null, and a value of 1 to 4 characters. No measure SHALL have two rehearsal marks. Anything else fails schema validation under the two-tier failure model.

#### Scenario: Chord past the last measure

- **WHEN** a file has a chord with `measureIndex` equal to the measure count
- **THEN** schema validation fails for that score

#### Scenario: Two chords at one position

- **WHEN** a file has two chords with the same `measureIndex` and `tickOffset`
- **THEN** schema validation fails for that score

#### Scenario: Rehearsal mark too long

- **WHEN** a file has a rehearsal annotation with value `Intro`
- **THEN** schema validation fails for that score

#### Scenario: Rehearsal mark on a part

- **WHEN** a file has a rehearsal annotation with a non-null `partId`
- **THEN** schema validation fails for that score

### Requirement: Tuplet sizes are validated at the IO boundary

On load, every note's `tuplet.ratio.actual` SHALL be a whole number from 2 to 11, read from the shared tuplet bounds. Anything else fails schema validation under the two-tier failure model. This guards the chord tick unit: a larger or fractional tuplet would put note positions between its whole ticks.

#### Scenario: 11-tuplet loads

- **WHEN** a file has a tuplet with `actual: 11`
- **THEN** the score loads

#### Scenario: 12-tuplet is rejected

- **WHEN** a file has a tuplet with `actual: 12`
- **THEN** schema validation fails for that score

#### Scenario: Fractional tuplet is rejected

- **WHEN** a file has a tuplet with `actual: 2.5`
- **THEN** schema validation fails for that score
