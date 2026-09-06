## MODIFIED Requirements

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

## ADDED Requirements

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
