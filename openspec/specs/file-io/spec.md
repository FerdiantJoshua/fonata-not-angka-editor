# file-io Specification

## Purpose
Defines how a score leaves and re-enters the application as a `.notangka` file on the user's disk: the envelope format, which file shapes are accepted, how version mismatches and malformed content are handled, and how the editor tracks the current filename and unsaved-changes state.

## Requirements

### Requirement: `.notangka` envelope format

A saved `.notangka` file SHALL be UTF-8 JSON containing a single envelope object with these fields:

- `format`: the literal string `"notangka"`. Identifies the file as belonging to this application.
- `version`: the `.notangka` format version at time of save, as a `"MAJOR.MINOR"` string (spec §3.18).
- `score`: the complete `Score` object.
- `exportPrefs`: an object reserved for output-target preferences that are not part of the score itself. It SHALL be written on every save and defaulted to an empty object when absent on read.
- `savedAt`: an ISO 8601 timestamp of when the file was written.

The envelope SHALL NOT carry editor or view state. Zoom, cursor position, active part, selection and panel state remain outside the file (spec §4.3).

#### Scenario: Saved file carries the envelope

- **WHEN** the user saves a score
- **THEN** the written file parses as JSON with `format: "notangka"`, a `version` string, a `score` object, an `exportPrefs` object and a `savedAt` timestamp

#### Scenario: View state is excluded

- **WHEN** a saved `.notangka` file is inspected
- **THEN** it contains no `zoom`, no cursor position, no active part and no panel state

#### Scenario: Round-trip preserves the score

- **WHEN** a score is saved to `.notangka` and that file is re-opened
- **THEN** the resulting `Score` is deeply equal to the score that was saved

---

### Requirement: Save writes a file to disk

The editor SHALL provide a Save action, reachable from the File menu and from `Ctrl+S`, that writes the current score as a `.notangka` file to the user's chosen location.

Save SHALL always present a destination choice — there is no silent overwrite of a previously opened file. The suggested filename SHALL derive from the current filename when one is known, and from the score title otherwise.

#### Scenario: Save produces a download

- **WHEN** the user triggers Save
- **THEN** the browser offers a `.notangka` file for the user to place on disk

#### Scenario: Ctrl+S is equivalent to the menu item

- **WHEN** the user presses `Ctrl+S`
- **THEN** the same Save behaviour occurs and the browser's own save-page action does not fire

#### Scenario: Suggested name follows the current filename

- **WHEN** the user opened `hymn.notangka` and then triggers Save
- **THEN** the suggested filename is `hymn.notangka`

---

### Requirement: Open accepts three file shapes

The Open action, reachable from the File menu and from `Ctrl+O`, SHALL accept a user-selected file and recognise three input shapes:

1. **Envelope** — an object with `format: "notangka"`. The score is taken from `score` and preferences from `exportPrefs`.
2. **Bare score** — an object carrying `Score` fields directly, with no envelope wrapper. This is the shape held in browser storage. `exportPrefs` defaults to empty.
3. **Storage dump** — an object with a single key `"not-angka-score-v1"` whose value is a JSON string. The inner string is parsed and treated as a bare score.

Shape recognition SHALL happen before validation, so that an unrecognised shape is reported as such rather than as a list of missing fields.

#### Scenario: Envelope file opens

- **WHEN** the user opens a file whose top level has `format: "notangka"`
- **THEN** the score inside `score` is loaded and `exportPrefs` is restored

#### Scenario: Bare score file opens

- **WHEN** the user opens a file whose top level is a `Score` object with no envelope wrapper
- **THEN** the score is loaded and `exportPrefs` defaults to empty

#### Scenario: Storage dump opens

- **WHEN** the user opens a file shaped `{"not-angka-score-v1": "<json string>"}`
- **THEN** the inner string is parsed and the score it holds is loaded

#### Scenario: Unrecognised shape is rejected by shape, not by field

- **WHEN** the user opens a JSON file that matches none of the three shapes
- **THEN** the editor reports that the file is not a recognised score file, and does not list individual missing score fields

---

### Requirement: Two-tier failure model on open

Failures while opening SHALL be separated into two tiers with different outcomes.

**Hard failures** leave the current score untouched and report an error. These are:

- content that is not valid JSON,
- content that matches none of the three accepted shapes,
- a file whose `version` is newer than the version the application supports,
- a file whose `version` has no resolvable upgrade path to the current version.

**Soft failures** are files that parse and match an accepted shape but do not satisfy the score schema. For these the editor SHALL report which fields are invalid and offer the user the choice to load the file anyway. Declining leaves the current score untouched.

The New Score action SHALL remain available and functional regardless of what was loaded, so a user who loads an invalid file always has a way out.

#### Scenario: Malformed JSON is a hard failure

- **WHEN** the user opens a file that is not valid JSON
- **THEN** an error is reported and the score currently in the editor is unchanged

#### Scenario: Newer format version is a hard failure

- **WHEN** the user opens a file whose `version` is greater than the application's current version
- **THEN** an error explains the file was created with a newer version of the editor, and the current score is unchanged

#### Scenario: Schema violation is a soft failure the user can override

- **WHEN** the user opens a structurally recognisable file that violates the score schema
- **THEN** the editor lists the offending fields and offers to load the file anyway

#### Scenario: Declining a soft failure preserves the current score

- **WHEN** the user is offered an invalid file and declines to load it
- **THEN** the score currently in the editor is unchanged

#### Scenario: Recovery is always possible

- **WHEN** the user has loaded an invalid file and the editor is in a bad state
- **THEN** New Score still produces a clean, working score

---

### Requirement: Version gating and migration on load

Every score entering the application SHALL pass through a version gate before it is used.

- A file at the current version loads directly.
- A file at an older version SHALL be upgraded to the current version by applying each registered migration step in order. Migrations are registered as ordered single-version steps (spec §3.18).
- A file at a version with no resolvable path to the current version SHALL be a hard failure.
- A MINOR version difference SHALL NOT require a migration step: fields added in a MINOR bump are optional on read and take documented defaults when absent.
- A MAJOR version difference SHALL require a registered migration step, because a MAJOR bump denotes a shape change that read-time defaulting cannot express.
- Scores at version 1.4 or earlier SHALL be upgraded to 2.0 by the registered 1.4 → 2.0 migration, which lifts each measure's `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, and `collapseGroupSize` into `Score.measureProperties`, and removes those fields and `index` from every part's measures.
- Scores that predate the current key change object shape SHALL still load, with a legacy string key change normalised to the object form using the score's tonic mode. This normalisation SHALL occur **within** the 1.4 → 2.0 migration, which is the last point at which the pre-2.0 shape is in hand; it is not a separate post-migration pass.
- Scores that predate `Part.hideEmptyVerses` (added v1.3) SHALL still load: the schema defaults an absent field to `null`, and every part with `hideEmptyVerses: null` is then normalised to `true` — preserving the hide-empty-verse rendering that pre-1.3 scores already displayed (see score-renderer spec), rather than silently reverting them to "show all" — before any renderer or mutation sees the score. A part explicitly saved as `false` (or `true`) is left untouched.

The migration SHALL NOT throw on any input that parses as JSON and matches an accepted shape. Two conflicts are possible in files written by a defective build, and each has a defined resolution:

- **Parts disagree on a property value at some measure index.** The value from `parts[0]` SHALL win, matching what every pre-2.0 reader already trusted, and the divergence SHALL be reported through the existing soft-failure issues channel so the user is told rather than silently corrected.
- **Parts have differing measure counts.** Shorter parts SHALL be padded up to the longest part's count with rest-filled measures (per the §3.1 pre-population rule, respecting each measure's effective time signature). Content SHALL NOT be truncated, and the file SHALL NOT be refused.

#### Scenario: Older file is upgraded

- **WHEN** a file at an older format version is opened and a migration path exists
- **THEN** the migrations are applied in order and the resulting score is at the current version

#### Scenario: MINOR-older file loads without a migration step

- **WHEN** a file at version `1.0` is opened while the current version is `1.1`
- **THEN** it loads successfully and the fields introduced in `1.1` take their documented default values

#### Scenario: Unreachable version is refused

- **WHEN** a file's version has no resolvable upgrade path to the current version
- **THEN** the load is a hard failure and the current score is unchanged

#### Scenario: A 1.4 file's per-part measure attributes are lifted to the score

- **WHEN** a file at version `1.4` is opened, whose measure 9 carries `keyChange: { key: "Db", tonicMode: "do" }` on all four parts
- **THEN** the loaded score has that value once at `measureProperties[9].keyChange`, no part's measure carries a `keyChange` field, and the score is at version `2.0`

#### Scenario: Legacy string key change is normalised

- **WHEN** a score at version 1.4 or earlier has a measure whose `keyChange` is a bare string
- **THEN** the 1.4 → 2.0 migration produces `{ key: <that string>, tonicMode: <the score's tonic mode> }` at that measure's property entry, before any renderer or mutation sees it

#### Scenario: Disagreeing parts resolve to part 0 with a reported issue

- **WHEN** a 1.4 file is opened in which measure 5 has `barlineEnd: "double"` on part 0 and `barlineEnd: "normal"` on part 2
- **THEN** `measureProperties[5].barlineEnd` becomes `"double"`, and the divergence is reported to the user through the soft-failure issues channel

#### Scenario: Ragged measure counts are padded, not truncated

- **WHEN** a 1.4 file is opened in which part 0 has 40 measures and part 3 has 38
- **THEN** part 3 is padded to 40 rest-filled measures, no notes are lost, `measureProperties.length` is 40, and the file opens

#### Scenario: Pre-1.3 file's missing hideEmptyVerses normalises to true

- **WHEN** a file saved before `Part.hideEmptyVerses` existed is opened (the field is entirely absent from its JSON)
- **THEN** the schema defaults it to `null` and it is then normalised to `true` before any renderer or mutation sees the score

### Requirement: Current filename and unsaved-changes tracking

The editor SHALL track the current filename and whether the score has unsaved changes.

- The current filename SHALL be the name of the file last opened or last saved, and SHALL be empty until the score has been opened from or saved to a file.
- The top bar SHALL display the current filename, falling back to the score title when no filename is known, and SHALL show a visible modified indicator whenever there are unsaved changes.
- Any score-modifying edit SHALL mark the score as having unsaved changes. A successful Save SHALL clear that state.
- Actions that discard the current score — New Score and Open — SHALL prompt for confirmation when there are unsaved changes, and SHALL proceed without prompting when there are none.

#### Scenario: Editing marks the score modified

- **WHEN** the user makes any change to the score
- **THEN** the top bar shows a modified indicator

#### Scenario: Saving clears the modified state

- **WHEN** the user saves a modified score
- **THEN** the modified indicator disappears and the top bar shows the saved filename

#### Scenario: Opening prompts when work is unsaved

- **WHEN** the user triggers Open while the score has unsaved changes
- **THEN** a confirmation is required before the current score is replaced

#### Scenario: New Score prompts when work is unsaved

- **WHEN** the user triggers New Score while the score has unsaved changes
- **THEN** a confirmation is required before the current score is discarded

#### Scenario: No prompt when nothing is unsaved

- **WHEN** the user triggers Open or New Score with no unsaved changes
- **THEN** the action proceeds immediately with no confirmation

#### Scenario: Filename falls back to the title

- **WHEN** no file has been opened or saved in this session
- **THEN** the top bar shows the score title in place of a filename

### Requirement: Measure property count is validated at the IO boundary

The score schema SHALL reject a score whose `measureProperties` length does not equal the measure count of every part. Because the length invariant cannot be expressed by the shape of the data alone, it SHALL be enforced where untrusted content enters the application, so that a malformed file fails on load with a field-level message rather than surfacing later as a rendering fault.

A score failing only this check is a soft failure under the existing two-tier model: the user is told which field is wrong and may load it anyway.

#### Scenario: Mismatched property count is reported

- **WHEN** a file is opened whose parts each have 40 measures but whose `measureProperties` has 39 entries
- **THEN** the load is a soft failure naming `measureProperties`, and the user is offered the choice to load it anyway

#### Scenario: Matching counts pass validation

- **WHEN** a file is opened whose `measureProperties` length equals every part's measure count
- **THEN** the length check contributes no issues

#### Scenario: A migrated file satisfies the invariant

- **WHEN** any 1.4 file is opened, including one with ragged part measure counts
- **THEN** the migration output satisfies the length check, because padding runs before validation

### Requirement: Version 3.0 migration retires the repeat barline values

A migration step from format version 2.x to 3.0 SHALL be registered, matched by MAJOR version so
one step covers every 2.x file.

Any `barlineEnd` holding `"repeatOpen"` or `"repeatClose"` SHALL be coerced to `"normal"`, and each
coercion SHALL be reported through the existing soft-failure issues channel so the user is told
something in their file changed.

The migration SHALL NOT attempt to translate those values into `repeatStart` or `repeatEnd`. The
values were never settable from the editing surface, and the renderer drew them at the opposite edge
from the one their name implies — so no file carries a reliable authoring intent to preserve, and
guessing one would silently move a mark.

Any score lacking `voltas` SHALL be given an empty array.

#### Scenario: Legacy repeat value is coerced and reported
- **WHEN** a 2.0 file with `barlineEnd: "repeatOpen"` at measure 0 is opened
- **THEN** measure 0's `barlineEnd` becomes `"normal"`, no repeat mark is set anywhere, and an issue naming the measure is reported

#### Scenario: Migration does not hard-fail on the retired values
- **WHEN** a 2.0 file containing the retired values is opened
- **THEN** the file opens successfully with issues reported, rather than being rejected as invalid

#### Scenario: Missing voltas becomes an empty array
- **WHEN** a 2.0 file with no `voltas` field is opened
- **THEN** the resulting score has `voltas: []`

#### Scenario: One step covers every 2.x file
- **WHEN** a file declares any 2.x version
- **THEN** the single registered 2.x to 3.0 step handles it, matched by MAJOR version rather than exact string

### Requirement: Repeat and volta data is validated at the IO boundary

The schema SHALL validate the new measure property fields and the volta collection on every
untrusted input — file open and localStorage hydration alike.

It SHALL enforce that:

- `barlineEnd` is one of the five current values, with the two retired repeat values rejected
- `repeatStart` and `repeatEnd` are booleans
- `repetitionCount` is either null or a positive integer
- every volta has `startIndex` less than or equal to `endIndex`
- every volta's range lies within the score's measure count
- no two volta ranges overlap

A file violating any of these SHALL be handled by the existing two-tier failure model rather than by
a new error path.

#### Scenario: Overlapping voltas are caught on open
- **WHEN** a file contains two voltas whose ranges overlap
- **THEN** it is rejected by validation through the existing failure model

#### Scenario: Out-of-range volta is caught on open
- **WHEN** a file contains a volta whose `endIndex` exceeds the score's measure count
- **THEN** it is rejected by validation

#### Scenario: Inverted volta range is caught on open
- **WHEN** a file contains a volta whose `startIndex` exceeds its `endIndex`
- **THEN** it is rejected by validation

#### Scenario: Non-positive repetition count is caught on open
- **WHEN** a file contains `repetitionCount: 0` or a negative value
- **THEN** it is rejected by validation

#### Scenario: Valid repeat structure round-trips
- **WHEN** a score with repeat marks, a repetition count, and two adjacent voltas is saved and reopened
- **THEN** every field and both volta ranges are identical to before the save

### Requirement: Files before 3.1 load with part-hiding off

A score at format version `3.0` SHALL load with no migration step, because `3.1` only adds optional fields (MINOR bump).

- Every part's missing `hideWhenEmpty` SHALL take `false`.
- A missing `displaySettings.showAllPartsOnFirstSystem` SHALL take `false`.

This applies to file open and localStorage hydration alike. The score renders exactly as it did before the fields existed.

#### Scenario: A 3.0 file opens unchanged

- **WHEN** a file saved at version `3.0` is opened
- **THEN** it loads without a migration step, every part has `hideWhenEmpty: false`, `showAllPartsOnFirstSystem` is `false`, and every part renders in every row

#### Scenario: New fields survive a round trip

- **WHEN** a score with Alto `hideWhenEmpty: true` and `showAllPartsOnFirstSystem: true` is saved and reopened
- **THEN** both values are preserved, and the file's version is `3.1`

#### Scenario: Wrong type is rejected at the IO boundary

- **WHEN** a file contains a part whose `hideWhenEmpty` is a string
- **THEN** schema validation fails for that score, following the existing two-tier failure model

### Requirement: Files before 3.4 load with no partial bars

A score at format version `3.3` or earlier (same MAJOR) SHALL load with no migration step, because `3.4` only adds an optional field. Every `measureProperties` entry's missing `partialLength` SHALL take `null`. A `partialLength` that is present SHALL be validated at the IO boundary: positive integer `numerator`, `denominator` one of 2, 4, 8, 16, 32. Anything else fails schema validation under the two-tier failure model.

#### Scenario: A 3.3 file opens unchanged

- **WHEN** a file saved at version `3.3` is opened
- **THEN** it loads without a migration step, every bar has `partialLength: null`, numbering starts at 1, and the file renders exactly as before

#### Scenario: Pickup survives a round trip

- **WHEN** a score with bar 0 and the last bar at `partialLength: {2,4}` is saved and reopened
- **THEN** both values are preserved and the file's version is `3.4`

#### Scenario: Invalid partialLength is rejected

- **WHEN** a file has a `partialLength` of `{ numerator: 2, denominator: 3 }`
- **THEN** schema validation fails for that score

### Requirement: Unsaved changes guard page unload

While the score has unsaved changes, the editor SHALL ask the browser to confirm before the page unloads, whether through tab close, window close, browser exit, reload or navigation away. The browser's own generic confirmation SHALL be used, because browsers do not allow custom text. When there are no unsaved changes, the page SHALL unload without any prompt.

This guard is best effort. Browsers that ignore the unload confirmation, such as some mobile browsers, are an accepted limitation.

#### Scenario: Closing with unsaved changes asks first

- **WHEN** the score has unsaved changes and the user closes the tab
- **THEN** the browser shows its leave-page confirmation before closing

#### Scenario: Cancelling keeps the editor open

- **WHEN** the leave-page confirmation is shown and the user cancels
- **THEN** the editor stays open with the score and its unsaved state unchanged

#### Scenario: No prompt after saving

- **WHEN** the user saves the score and then closes the tab without further edits
- **THEN** the tab closes with no confirmation

#### Scenario: No prompt on a clean start

- **WHEN** the app has just loaded and no edit has been made
- **THEN** closing the tab shows no confirmation

### Requirement: Files before 3.6 load with default change-label styles

A score at format version `3.5` or earlier (same MAJOR) SHALL load with no migration step, because `3.6` only adds optional fields. Key changes and time signature changes without `italic` / `bold` SHALL load as they are and render with the default style for their kind. When present, `italic` and `bold` SHALL be validated at the IO boundary as booleans. Anything else fails schema validation under the two-tier failure model.

#### Scenario: A 3.5 file opens unchanged

- **WHEN** a file saved at version `3.5` with a key change and a meter change is opened
- **THEN** it loads without a migration step and both labels render exactly as before

#### Scenario: Styles survive a round trip

- **WHEN** a score with a key change at `italic: false, bold: true` is saved and reopened
- **THEN** both values are preserved and the file's version is `3.6`

#### Scenario: Invalid style is rejected

- **WHEN** a file has a key change with `bold: "yes"`
- **THEN** schema validation fails for that score

### Requirement: Credits keep their line breaks through save and load

Line breaks inside the lyricist, composer and arranger texts SHALL be preserved exactly by save, open, autosave and hydration. No format version change is involved: these fields were already free text.

#### Scenario: Multi-line credit round trip

- **WHEN** a score with a two-line lyricist is saved and reopened
- **THEN** the lyricist still has the same two lines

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

### Requirement: MusicXML export settings in `exportPrefs`

`exportPrefs.musicxml` SHALL hold the MusicXML export settings: `baseOctave` (integer 1–7) and `parts`, a map from part id to `{ octaveShift, clef }`, with `octaveShift` an integer from −2 to +2 and `clef` one of `"treble"`, `"treble-8vb"` or `"bass"`. Save SHALL write it and Open SHALL restore it unchanged. Other `exportPrefs` keys SHALL be kept as they were. A missing or malformed `musicxml` entry SHALL fall back to the defaults without failing the open. The settings SHALL also survive a page reload through autosave. They SHALL travel with a score kept under File → Recent and come back when it is restored.

#### Scenario: Settings survive save and open

- **WHEN** the user exports with Base octave 4 and Bass shift −1, saves, and re-opens the file
- **THEN** `exportPrefs.musicxml` holds Base octave 4 and the Bass part's shift −1, and the export dialog shows them

#### Scenario: Settings survive a reload

- **WHEN** the user exports with Bass shift −1 and reloads the page without saving
- **THEN** the export dialog still shows Bass shift −1

#### Scenario: Recent restore brings its settings back

- **WHEN** a score exported with Bass shift −1 is replaced by New Score and later restored from File → Recent
- **THEN** the export dialog shows Bass shift −1

#### Scenario: Unknown keys are kept

- **WHEN** a file whose `exportPrefs` holds `{ "foo": "bar" }` is opened, exported to MusicXML and saved
- **THEN** the saved `exportPrefs` still holds `"foo": "bar"` alongside `musicxml`

#### Scenario: Malformed entry falls back

- **WHEN** a file's `exportPrefs.musicxml.baseOctave` is `"high"`
- **THEN** the file opens without a schema warning and the export dialog shows Base octave 4

#### Scenario: No format version change

- **WHEN** a score is saved after a MusicXML export
- **THEN** the envelope `version` is the current format version (`3.9`), unchanged by this feature
