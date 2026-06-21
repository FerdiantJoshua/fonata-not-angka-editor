## ADDED Requirements

### Requirement: Annotation create / update / delete mutations

The mutation layer (`src/model/mutations.ts`) SHALL provide pure functions that return a new
`Score` (never mutating in place) for the following annotation operations:

- Create a `dynamic`, `text`, `modulationCue`, or `tempoChange` annotation anchored by
  `{ partId, measureIndex, noteId }`, generating a unique `id`.
- Update an existing annotation's `value` and `italic` by `id`.
- Delete an annotation by `id`.
- Upsert a `dynamic` at a slot: if a `dynamic` already exists at the same `{ partId, measureIndex,
  noteId }`, replace its `value` rather than create a duplicate.

These mutations operate on `score.annotations`. A `keyChange` annotation type SHALL NOT be created
by any mutation — key changes are written via the measure-level mutation below.

#### Scenario: Create a dynamic annotation

- **WHEN** a `mf` dynamic is created at a Soprano note slot
- **THEN** the returned score's `annotations` contains a new entry `{ type: "dynamic", value: "mf", partId: <soprano>, measureIndex, noteId, id }` and the input score is unchanged

#### Scenario: Upsert replaces an existing dynamic at the same slot

- **WHEN** a `dynamic` already exists at a slot and a new dynamic value is placed at the same slot/part
- **THEN** the existing annotation's `value` is replaced and no duplicate is added

#### Scenario: Delete an annotation by id

- **WHEN** delete is called with an annotation id present in `score.annotations`
- **THEN** the returned score omits that annotation and all others are preserved

### Requirement: Key change is set on the measure, not as an annotation

The mutation layer SHALL provide a function to set or clear `Measure.keyChange` for a given
measure index across the score. Setting a key change SHALL write only the measure field and SHALL
NOT add anything to `score.annotations`.

#### Scenario: Set a key change on a measure

- **WHEN** a key change of `Db` is set at measure index 9
- **THEN** the measure at index 9 has `keyChange: "Db"` and `score.annotations` is unchanged

#### Scenario: Clear a key change

- **WHEN** a key change is cleared at a measure that had one
- **THEN** that measure's `keyChange` becomes `null`
