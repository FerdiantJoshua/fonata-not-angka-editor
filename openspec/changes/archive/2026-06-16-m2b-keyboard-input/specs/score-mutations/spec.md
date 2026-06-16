## ADDED Requirements

### Requirement: Mutations are pure functions

All score mutations SHALL live in `src/model/mutations.ts` as pure functions of the form `(score: Score, …) → { score: Score, newCursor: CursorPosition }` (or `→ CursorPosition` for pure cursor moves). They SHALL NOT read or write the store, perform I/O, or mutate their inputs — they return a new `Score`. The keyboard handler is responsible for calling `setScore` / `setEditorState` with the results.

#### Scenario: Mutation does not mutate input

- **WHEN** a mutation function is called with a `score`
- **THEN** the passed `score` object is unchanged and a new `score` is returned

#### Scenario: Mutation returns the next cursor

- **WHEN** an insert or delete mutation completes
- **THEN** it returns both the new `score` and the `newCursor` the editor should move to

### Requirement: Measures are pre-populated with rests

When a measure is created, it SHALL be filled with rests that exactly sum to the active time signature: `numerator` rests whose `duration` is the unit implied by the `denominator` (4 → quarter, 8 → eighth, 2 → half-equivalent stored as the model allows). For example, 4/4 → `[0q, 0q, 0q, 0q]`, 3/4 → `[0q, 0q, 0q]`, 6/8 → `[0e, 0e, 0e, 0e, 0e, 0e]`. This guarantees the cursor always lands on a real element; no ghost/placeholder cell is used.

#### Scenario: New 4/4 measure is four quarter rests

- **WHEN** a measure is created under a 4/4 time signature
- **THEN** its `notes` array is four `type: "rest"` notes each with `duration: "quarter"`

#### Scenario: New 6/8 measure uses the denominator unit

- **WHEN** a measure is created under a 6/8 time signature
- **THEN** its `notes` array is six `type: "rest"` notes each with `duration: "eighth"`

### Requirement: Note entry — replace with remainder fill

`insertNoteAtCursor` and `insertRestAtCursor` SHALL replace the element at the cursor according to the relationship between the typed duration `d` and the rest duration `D` at the cursor (spec §3.4.1):

- **Equal (`d == D`):** 1:1 replace; cursor advances by one position.
- **Shorter (`d < D`):** replace with `[entry_d, remainder_rests]`, where the remainder fills `D − d` ticks using a greedy largest-first fill (whole→half→quarter→eighth→sixteenth→thirtysecond); cursor advances to the first remainder rest.
- **Longer (`d > D`):** greedily consume subsequent **consecutive rests** until enough ticks accumulate, then write `[entry_d, remainder_rests]`. Consumption stops at the first non-rest note and never overwrites it.

A pitch entry produces a `type: "note"` with the given `degree`, applying the sticky `octave`, `accidental`, and `articulations` modifiers. A rest entry produces a `type: "rest"`.

#### Scenario: Equal duration is a simple replace

- **WHEN** the active duration is quarter and the cursor is on a quarter rest, and the user types a pitch
- **THEN** that rest becomes a quarter note of the typed degree and the cursor advances one position

#### Scenario: Shorter duration fills the remainder

- **WHEN** a 4/4 measure is `[0q, 0q, 0q, 0q]`, the active duration is eighth, the cursor is at index 0, and the user types degree 4
- **THEN** the measure becomes `[4e, 0e, 0q, 0q, 0q]` and the cursor moves to index 1 (the new eighth rest)

#### Scenario: Longer duration consumes following rests

- **WHEN** a measure is `[4e, 0e, 0q, 0q]`, the active duration is quarter, and the cursor is at index 1 (the `0e`), and the user types degree 3
- **THEN** the editor consumes the `0e` and half of the following `0q`, producing `[4e, 3q, 0e, 0q]`

### Requirement: Cross-measure consume and auto-append

When a longer-than-rest entry (or a whole/half expansion) needs more ticks than the current measure has in trailing rests, consumption SHALL continue into subsequent measures' leading rests, still stopping at the first non-rest note. If the current measure is the **last** measure in the part, a new measure SHALL be auto-appended (pre-populated with rests) and consumption continues into it. If even an appended full measure cannot supply enough ticks (the entry is wider than a whole measure), the entry SHALL be rejected with a validation warning and the score left unchanged.

#### Scenario: Consume crosses into the next measure

- **WHEN** the trailing rests of the current measure are insufficient for the entry and the next measure begins with rests
- **THEN** consumption continues into the next measure's leading rests until enough ticks accumulate

#### Scenario: Auto-append at end of part

- **WHEN** the entry needs more ticks than remain and the cursor is in the last measure of the part
- **THEN** a new pre-populated measure is appended and consumption continues into it

#### Scenario: Over-wide entry is rejected

- **WHEN** the entry is wider than a full measure even after an append
- **THEN** the entry is rejected, a validation warning is surfaced, and the score is unchanged

### Requirement: Whole and half duration expansion

When the active duration mode is Whole (`Shift+1`) or Half (`Shift+2`), an entry SHALL be expanded atomically before placement (spec §3.4):

- Whole pitch → `[note quarter, dot quarter, dot quarter, dot quarter]`.
- Half pitch → `[note quarter, dot quarter]`.
- Whole rest → four quarter rests; Half rest → two quarter rests (dots are never used for rests).

The expanded sequence is then placed using the greedy-consume rule (Case 4 of §3.4.1). This is the only path by which expanded quarter-plus-dot runs enter a non-tuplet measure; the data model never stores `duration: "half"`/`"whole"` outside tuplets.

#### Scenario: Half pitch expands to quarter-plus-dot

- **WHEN** the active mode is Half and the user types a pitch into sufficient rest space
- **THEN** a `[note quarter, dot quarter]` pair is inserted and the cursor lands after the dot

#### Scenario: Whole rest expands to four quarter rests

- **WHEN** the active mode is Whole and the user presses `0`
- **THEN** four quarter rests are inserted (no dots) and the cursor lands after the last rest

### Requirement: Dot insertion

`insertDotAtCursor` SHALL insert a single `type: "dot"` Note immediately after the cursor note, with `duration` equal to the active duration mode normalized to the model's allowed non-tuplet values (Whole/Half mode → `quarter`). The cursor note MUST be a non-rest note; pressing `.` on a rest, or at measure index 0 with no preceding note, SHALL be rejected. **Dot-after-dot is allowed** (double-dotted notes and half/whole runs). Dot insertion pushes the remaining sequence right and MAY overflow the measure (validation flag) — it does not use the replace/consume model.

#### Scenario: Dot after a note

- **WHEN** the cursor is on a quarter note and the user presses `.` with quarter active
- **THEN** a `type: "dot"` note with `duration: "quarter"` is inserted immediately after it

#### Scenario: Dot after a rest is rejected

- **WHEN** the cursor is on a rest and the user presses `.`
- **THEN** the action is rejected and the score is unchanged

#### Scenario: Dot-after-dot is allowed

- **WHEN** the cursor is on an existing `type: "dot"` note and the user presses `.`
- **THEN** a second dot is inserted (supporting double-dotted durations)

### Requirement: Delete replaces with a rest

`deleteAtCursor` SHALL replace the note at the cursor with a `type: "rest"` of the **same duration**. If the element is a `type: "dot"`, it is replaced with a `type: "rest"` of the same duration. No adjacent-rest merging is performed. The cursor SHALL stay on the newly placed rest (it does not advance).

#### Scenario: Delete a note leaves a same-duration rest

- **WHEN** the cursor is on an eighth note and the user presses Delete
- **THEN** that element becomes an eighth rest and the cursor stays on it

#### Scenario: Delete a dot leaves a same-duration rest

- **WHEN** the cursor is on a `type: "dot"` of duration quarter and the user presses Backspace
- **THEN** that element becomes a quarter rest and the cursor stays on it

### Requirement: Cursor navigation mutations

The module SHALL provide pure cursor moves that clamp to valid positions:

- `moveCursor(score, cursor, "left" | "right")` — one note within/across measures in the part.
- `moveCursor(score, cursor, "up" | "down")` — to the adjacent part row (voice), preserving a sensible horizontal position.
- `moveToNextMeasure` / `moveToPrevMeasure` — to the first note of the adjacent measure (`Tab` / `Shift+Tab`).

#### Scenario: Right at end of measure moves to next measure

- **WHEN** the cursor is on the last note of a measure and `moveCursor(..., "right")` is called
- **THEN** the cursor moves to the first note of the next measure (if one exists)

#### Scenario: Tab jumps to next measure start

- **WHEN** `moveToNextMeasure` is called
- **THEN** the cursor lands on index 0 of the following measure

### Requirement: Measure-level mutations

- `insertMeasureAfterCursor` SHALL insert a new pre-populated measure after the cursor's measure and place the cursor at its first note (`Ctrl+Enter`).
- `deleteMeasureAtCursor` SHALL remove the cursor's measure and place the cursor on a valid neighboring position (`Ctrl+Backspace`); a confirmation is required when the measure is non-empty (contains any non-rest note).

#### Scenario: Insert measure after cursor

- **WHEN** `insertMeasureAfterCursor` is called
- **THEN** a new pre-populated measure appears immediately after the current one and the cursor moves to its first note

#### Scenario: Delete non-empty measure requires confirmation

- **WHEN** `deleteMeasureAtCursor` targets a measure containing a non-rest note
- **THEN** the deletion proceeds only after user confirmation
