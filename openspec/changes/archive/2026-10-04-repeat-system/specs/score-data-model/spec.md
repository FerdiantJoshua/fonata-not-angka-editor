## ADDED Requirements

### Requirement: Barline vocabulary carries no repeat values

`BarlineType` SHALL be `"normal" | "double" | "final" | "heavy" | "double-heavy"`.

`"repeatOpen"` and `"repeatClose"` SHALL be removed from it. A repeat is not a barline style: an
open repeat belongs at a measure's left edge while `barlineEnd` renders at its right, so encoding
one as a value of the other makes a wrong position representable. Repeats are booleans on the
measure property entry — see the repeat-structure capability.

This supersedes the `BarlineType` line in the "Canonical Score type hierarchy" Requirement's type
listing. No separate `barlineStart` field SHALL be introduced: the only start-of-measure mark with
semantic weight is the open repeat, and a section-opening double bar is already expressible as the
preceding measure's `barlineEnd`.

`Score.version` SHALL become `"3.0"` — a MAJOR bump, because removing enum values is breaking.

#### Scenario: Repeat values are not assignable
- **WHEN** any code or file attempts to set `barlineEnd` to `"repeatOpen"` or `"repeatClose"`
- **THEN** it is not a valid `BarlineType` value

#### Scenario: Extended end vocabulary is available
- **WHEN** a measure's `barlineEnd` is set to `"heavy"` or `"double-heavy"`
- **THEN** the value is valid and renders as its corresponding barline form

#### Scenario: No start-of-measure barline field exists
- **WHEN** the canonical types are inspected
- **THEN** `MeasureProperty` has no `barlineStart` field

### Requirement: Volta spans are stored on the Score

`Score` SHALL carry `voltas: Volta[]`, where a `Volta` is
`{ id: string; startIndex: number; endIndex: number; text: string }` with an inclusive measure
range.

Voltas SHALL live on the `Score`, not on any `Part` and not on `MeasureProperty`, for the same
reason `slurs`, `annotations`, `lineBreaks`, and `pageBreaks` do: a volta covers a measure range,
and this model stores per-index facts on the measure property entry while storing spans on the
score.

`Score.voltas` SHALL be an array with no ordering guarantee. Ranges SHALL NOT overlap, and
`startIndex` SHALL be less than or equal to `endIndex`.

#### Scenario: Voltas are score-level, not part-level
- **WHEN** a volta is created over measures 5-7 in a four-part score
- **THEN** exactly one entry is added to `score.voltas` and no `Part` is modified

#### Scenario: Voltas are not measure properties
- **WHEN** `MeasureProperty` is inspected
- **THEN** it carries no volta field, and volta membership is determined only by a range in `score.voltas`

#### Scenario: Empty by default
- **WHEN** a score is created with no repeat structure
- **THEN** `score.voltas` is an empty array, never null or undefined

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
