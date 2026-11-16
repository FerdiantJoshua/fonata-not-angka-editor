# Spec Delta

## MODIFIED Requirements

### Requirement: Annotations stored at Score level

`Score.annotations` SHALL be `Annotation[]`. No `dynamic` or `textAbove` on Note. The
`AnnotationType` union SHALL be `"dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation" | "rehearsal"`. It SHALL
NOT include `"keyChange"`: key changes are measure-boundary events stored on `Measure.keyChange`,
not as free-floating, note-anchored annotations. A `"rehearsal"` annotation SHALL have `partId: null`,
`noteId: null` and `endNoteId: null`, and a value of 1 to 4 characters.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5
- **THEN** `Score.annotations` has `{ type: "dynamic", value: "mf", measureIndex: 4, partId: <id> , noteId: <id>}`

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all parts
- **THEN** `Score.annotations` contains an entry with `partId: null`

#### Scenario: Key change is not an annotation type
- **WHEN** a key change is set at a measure
- **THEN** it is stored on `Measure.keyChange` and `Score.annotations` contains no entry of type `keyChange` (no such `AnnotationType` value exists)

#### Scenario: Rehearsal mark is a measure-anchored annotation
- **WHEN** a rehearsal mark `A` is added at bar 9
- **THEN** `Score.annotations` has `{ type: "rehearsal", value: "A", measureIndex: 8, partId: null, noteId: null, endNoteId: null }`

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
- `lyricFontSize`: `null` — lyric text size in px. `null` means "follow the score font": the lyric size is `fontSize × 0.82`, so it keeps tracking the global font-size setting. A number sets the lyric size independently of `fontSize`.
- `showChords`: `true` — when false, chord symbols are omitted from both the on-screen score and printed output, and no chord band is reserved. The chords stay in `Score.chords`.

`pageSize` and `showBarNumbers` were introduced in format version `1.1` and are optional on read: a score saved at version `1.0` omits them and SHALL take the defaults above.

`showAllPartsOnFirstSystem` was introduced in format version `3.1` and is optional on read: a score saved at version `3.0` or earlier omits it and SHALL take the default above.

`lyricFontSize` was introduced in format version `3.3` and is optional on read: a score saved at version `3.2` or earlier omits it and SHALL take the default above, so its lyrics render at exactly the size they had before.

`showChords` was introduced in format version `3.8` and is optional on read: a score saved at version `3.7` or earlier omits it and SHALL take the default above.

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

#### Scenario: Version 3.2 scores keep their lyric size
- **WHEN** a score saved at format version `3.2` is loaded
- **THEN** `lyricFontSize` is `null` and lyrics render at `fontSize × 0.82`

#### Scenario: Null lyric size follows the global font size
- **WHEN** `lyricFontSize` is `null` and the user changes `fontSize` from 16 to 20
- **THEN** the lyric text size changes from 13.12px to 16.4px

#### Scenario: Explicit lyric size is independent of the global font size
- **WHEN** `lyricFontSize` is 14 and the user changes `fontSize` from 16 to 20
- **THEN** lyric text stays at 14px and survives a save/reload unchanged

#### Scenario: Version 3.7 scores show chords
- **WHEN** a score saved at format version `3.7` is loaded
- **THEN** `showChords` is `true`

#### Scenario: Hidden chords survive a round-trip
- **WHEN** a score with `showChords: false` and two chords is saved and reloaded
- **THEN** `showChords` is still `false` and both chords are still in `Score.chords`

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.8"`.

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

## ADDED Requirements

### Requirement: Chords are stored at Score level

`Score.chords` SHALL be a list of chord symbols, each `{ id, measureIndex, tickOffset, text }`, stored at Score level like `slurs`, `annotations` and `voltas`. A chord SHALL NOT be stored on a part, a measure or a note. `tickOffset` is a non-negative whole number of ticks from the measure's start, in the fixed chord tick unit: ticks per quarter note = the least common multiple of `DEFAULT_DIVISION` and every allowed tuplet size (2 to 11), which is 27720 today. It is derived from those constants, never written as a literal, and is independent of the measure's layout division. `text` is non-empty. No two chords share a `measureIndex` and `tickOffset`. `Score.chords` is optional on read and defaults to empty.

#### Scenario: Chord shape

- **WHEN** a chord `G7` is typed at the start of beat 3 of bar 5 in 4/4
- **THEN** `Score.chords` has `{ id: <id>, measureIndex: 4, tickOffset: 55440, text: "G7" }` (two quarter notes × 27720)

#### Scenario: Older score has no chords

- **WHEN** a score saved at format version `3.7` is loaded
- **THEN** `Score.chords` is empty

### Requirement: Tuplet size is limited to 2 to 11

A tuplet's `ratio.actual` SHALL be a whole number from 2 to 11. The bounds SHALL be defined once, as shared constants, and every place that needs them (file validation, the chord tick unit) SHALL read those constants. The editor's own tuplet entry (`Alt+2` to `Alt+7`) is unchanged: it stays inside the limit.

#### Scenario: Largest allowed tuplet

- **WHEN** a score holds an 11-tuplet
- **THEN** it is a valid score, and every note position in that measure is a whole number in the chord tick unit

#### Scenario: Chord unit follows the constants

- **WHEN** `DEFAULT_DIVISION` or the tuplet bounds change
- **THEN** the chord tick unit changes with them, with no other number to update
