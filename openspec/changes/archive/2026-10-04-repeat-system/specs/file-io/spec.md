## ADDED Requirements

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
