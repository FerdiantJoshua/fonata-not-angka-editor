# score-mutations — Delta Spec

## MODIFIED Requirements

### Requirement: Key change is set on the measure, not as an annotation

The mutation layer SHALL provide a function to set or clear `Measure.keyChange` for a given
measure index across the score. The value written is the `KeyChange` object `{ key, tonicMode }`
(see score-data-model) — the tonic mode is part of the change itself. Setting a key change SHALL
write only the measure field: it SHALL NOT add anything to `score.annotations` and SHALL NOT
modify `Score.tonicMode`.

#### Scenario: Set a key change on a measure

- **WHEN** a key change of `{ key: "Db", tonicMode: "do" }` is set at measure index 9
- **THEN** the measure at index 9 has that `keyChange` object across every part and `score.annotations` is unchanged

#### Scenario: Clear a key change

- **WHEN** a key change is cleared at a measure that had one
- **THEN** that measure's `keyChange` becomes `null`

#### Scenario: Score-level tonic mode is never touched

- **WHEN** a key change with `tonicMode: "la"` is set on a score whose `tonicMode` is `"do"`
- **THEN** `Score.tonicMode` remains `"do"` and the header key line is unaffected

## ADDED Requirements

### Requirement: In-place pitch replace keeps the cursor

`replaceInPlaceAtCursor(score, cursor, build)` SHALL replace only the note at the cursor slot — preserving the slot's `duration`, `tuplet`, and `voice` via the `build` callback contract — and SHALL return the **unchanged** cursor as `newCursor` (it previously advanced right; select-mode editing requires the cursor to stay on the edited slot). It is the engine behind select-mode `1`–`7` / `0` replacement.

#### Scenario: Cursor stays after replace

- **WHEN** `replaceInPlaceAtCursor` replaces the note at `{ measureIndex: 2, noteIndex: 3 }`
- **THEN** the returned `newCursor` is `{ measureIndex: 2, noteIndex: 3 }` in the same part

### Requirement: Duration re-place mutation

The mutation layer SHALL provide `replaceDurationAtCursor(score, cursor, duration)` implementing select-mode duration change:

- Builds an insert sequence for the new duration exactly as `insertNoteAtCursor` / `insertRestAtCursor` would (whole/half expansion, beat-crossing decomposition), but seeded from the existing cursor note's identity (`degree`, `octave`, `accidental`, `articulations`, `tied`; a rest stays a rest).
- Routes through `placeSequence` for plain content and through the bounded tuplet-group path for tuplet members.
- Returns the original cursor position (clamped to the measure's new note count) — the cursor does not advance.
- Is a no-op returning the original score when the cursor slot is a `type: "dot"` note.
- Propagates `placeSequence` / tuplet-path warnings (`over-wide`, `tuplet-overflow`) with the score unchanged on rejection.

#### Scenario: Identity survives the re-place

- **WHEN** a quarter note of degree 6 with a flat and an accent is re-placed as an eighth
- **THEN** the resulting eighth note has degree 6, the flat, and the accent, and an eighth rest fills the freed ticks

#### Scenario: Dot slot is a no-op

- **WHEN** `replaceDurationAtCursor` is called with the cursor on a `type: "dot"` slot
- **THEN** the returned score is the original score unchanged

### Requirement: Effective tonic mode accessor

The accessor layer SHALL provide `effectiveTonicMode(score, measureIndex): TonicMode` — a single forward walk over `Measure.keyChange` marks from measure 0, returning the `tonicMode` of the nearest key change at or before the given measure, falling back to `Score.tonicMode` when none precedes it. The key-change dialog seeds its tonic-mode selector from this accessor.

#### Scenario: Falls back to the score tonic mode

- **WHEN** no measure at or before index 5 carries a `keyChange`
- **THEN** `effectiveTonicMode(score, 5)` returns `score.tonicMode`

#### Scenario: Nearest preceding change wins

- **WHEN** measure 9 carries `keyChange: { key: "Db", tonicMode: "la" }` and no later change exists
- **THEN** `effectiveTonicMode(score, 15)` returns `"la"`
