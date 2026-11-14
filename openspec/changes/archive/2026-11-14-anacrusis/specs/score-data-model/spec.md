# Spec Delta

## MODIFIED Requirements

### Requirement: Measure properties are a score-wide single source

Barline, meter change, key change, multi-rest collapse state, and repeat marks SHALL be stored
exactly once per measure index, in `Score.measureProperties`, and SHALL NOT be duplicated onto any
`Part`. Every reader SHALL consult `Score.measureProperties[i]`; no reader may derive these values
from a particular part.

`MeasureProperty` SHALL carry, in addition to `barlineEnd`, `timeSignatureChange`, `keyChange`,
`collapsed`, and `collapseGroupSize`:

- `repeatStart: boolean` — the repeat opens at this measure's left edge
- `repeatEnd: boolean` — the repeat closes at this measure's right edge
- `repetitionCount: number | null` — total passes when `repeatEnd` is true; `null` means the
  conventional two and renders no label
- `partialLength: { numerator: number; denominator: number } | null` — this bar's expected
  length as a fraction of a whole note (e.g. `{2,4}` = two quarter beats), for a bar that is
  intentionally shorter than its time signature. `null` means the bar is expected to fill its
  effective time signature. A pickup is bar 0 with a non-null `partialLength` (see the anacrusis
  capability)

Volta brackets are deliberately **not** among these fields: a volta covers a measure range rather
than a single index, so it is stored as a span on the `Score` — see the "Volta spans are stored on
the Score" Requirement.

`Score.measureProperties.length` SHALL equal the measure count of every part. It is the
authoritative measure count for the score.

This length invariant SHALL hold after **every** action that produces a score, including actions
that replace the score wholesale rather than mutating it — New Score, file open, and localStorage
hydration. An action that rebuilds `Score.parts` SHALL rebuild `Score.measureProperties` to match,
and SHALL NOT allow the previous score's entries to survive into the new one. The same applies to
`Score.voltas`: an action that rebuilds the score SHALL reset it rather than let the previous
score's spans survive.

This makes cross-part divergence of these attributes unrepresentable, replacing an invariant that
was previously maintained by convention — each writer fanning out across every part, and each reader
trusting `score.parts[0]`.

#### Scenario: A property is stored once, not per part
- **WHEN** a key change is set at measure 9 of a four-part score
- **THEN** exactly one value is written, at `score.measureProperties[9].keyChange`, and no `Part` is modified

#### Scenario: A repeat mark is stored once, not per part
- **WHEN** `repeatEnd` is set at measure 9 of a four-part score
- **THEN** exactly one value is written, at `score.measureProperties[9].repeatEnd`, and no `Part` is modified

#### Scenario: Every part observes the same measure properties
- **WHEN** any part is consulted for the barline, meter change, key change, collapse state, or repeat marks at measure 9
- **THEN** the answer comes from `score.measureProperties[9]` and is identical regardless of which part prompted the question

#### Scenario: Hidden first part does not change what is read
- **WHEN** `score.parts[0]` is hidden (`visible: false`) and the score is laid out
- **THEN** measure properties render identically to when it is visible, because no reader selects a part to read them from

#### Scenario: Measure count comes from the property list
- **WHEN** code needs the number of measures in the score
- **THEN** it reads `score.measureProperties.length` rather than the measure count of any particular part

#### Scenario: New Score resets measure properties

- **WHEN** the user creates a new 16-measure score while the current score has 40 measures carrying key changes, meter changes, non-default barlines, repeat marks, and a collapsed block
- **THEN** the resulting score has exactly 16 default `measureProperties` entries — no key change, no meter change, `barlineEnd` per the new score's own structure, `collapsed: false`, `collapseGroupSize: null`, `repeatStart: false`, `repeatEnd: false`, `repetitionCount: null` — and none of the previous score's entries survive

#### Scenario: New Score resets voltas

- **WHEN** the user creates a new score while the current score carries volta brackets
- **THEN** the resulting score has `voltas: []`, and none of the previous score's spans survive

#### Scenario: New Score satisfies the length invariant

- **WHEN** a new score is created with any measure count from the New Score dialog
- **THEN** `measureProperties.length` equals that count and equals every part's measure count, so the score saves without a validation issue

#### Scenario: Adding a part copies no measure attributes
- **WHEN** a new part is added to a score that has key changes, meter changes, repeat marks, and collapsed blocks
- **THEN** the new part receives only rest-filled measures, and all attribute kinds continue to apply to it because they were never per-part

#### Scenario: partialLength defaults to a full bar
- **WHEN** a measure property entry is created by any mutation, New Score, or file load without the field
- **THEN** its `partialLength` is `null`

#### Scenario: partialLength travels with its bar
- **WHEN** bar 0 has `partialLength: {2,4}` and the user inserts a measure after bar 3
- **THEN** bar 0 still has `partialLength: {2,4}` and the inserted bar has `null`

### Requirement: Format version constant and MINOR-bump semantics

The application SHALL define a single current format version constant, and it SHALL be the only place the current `.notangka` format version is stated. Its value SHALL be `"3.4"`.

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
