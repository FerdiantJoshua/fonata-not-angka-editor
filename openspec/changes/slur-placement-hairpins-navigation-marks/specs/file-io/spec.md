## MODIFIED Requirements

### Requirement: Version gating and migration on load

Every score entering the application SHALL pass through a version gate before it is used.

- A file at the current version loads directly.
- A file at an older version SHALL be upgraded to the current version by applying each registered migration step in order. Migrations are registered as ordered single-version steps (spec §3.18).
- A file at a version with no resolvable path to the current version SHALL be a hard failure.
- A MINOR version difference SHALL NOT require a migration step: fields added in a MINOR bump are optional on read and take documented defaults when absent.
- Scores that predate the current `Measure.keyChange` object shape SHALL still load, with a legacy string key change normalised to the object form using the score's tonic mode.
- Scores that predate `Part.hideEmptyVerses` (added v1.3) SHALL still load: the schema defaults an absent field to `null`, and every part with `hideEmptyVerses: null` is then normalised to `true` — preserving the hide-empty-verse rendering that pre-1.3 scores already displayed (see score-renderer spec), rather than silently reverting them to "show all" — before any renderer or mutation sees the score. A part explicitly saved as `false` (or `true`) is left untouched.
- Scores that predate `Annotation.endNoteId` (added v1.4) SHALL still load: the schema defaults an
  absent field to `null`, making every annotation in such a file a point annotation — which is
  exactly what it was when the file was written, since spans did not yet exist. This is a MINOR bump
  handled entirely by the documented default, so **no migration step is registered for it**.

#### Scenario: Older file is upgraded

- **WHEN** a file at an older format version is opened and a migration path exists
- **THEN** the migrations are applied in order and the resulting score is at the current version

#### Scenario: MINOR-older file loads without a migration step

- **WHEN** a file at version `1.0` is opened while the current version is `1.1`
- **THEN** it loads successfully and the fields introduced in `1.1` take their documented default values

#### Scenario: Unreachable version is refused

- **WHEN** a file's version has no resolvable upgrade path to the current version
- **THEN** the load is a hard failure and the current score is unchanged

#### Scenario: Legacy string key change is normalised

- **WHEN** a loaded score has a measure whose `keyChange` is a bare string
- **THEN** it becomes `{ key: <that string>, tonicMode: <the score's tonic mode> }` before any renderer or mutation sees it

#### Scenario: Pre-1.3 file's missing hideEmptyVerses normalises to true

- **WHEN** a file saved before `Part.hideEmptyVerses` existed is opened (the field is entirely absent from its JSON)
- **THEN** the schema defaults it to `null` and it is then normalised to `true` before any renderer or mutation sees the score

#### Scenario: Pre-1.4 file's missing endNoteId defaults to null

- **WHEN** a file saved at version `1.3` is opened while the current version is `1.4`
- **THEN** every annotation loads with `endNoteId: null` and behaves as a point annotation, with no migration step involved

#### Scenario: No migration step is registered for the 1.4 bump

- **WHEN** the registered migration steps are inspected
- **THEN** there is no step targeting `1.4`, because the MINOR default rule covers the only field it introduced
