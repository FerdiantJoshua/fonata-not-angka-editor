## ADDED Requirements

### Requirement: Volta mutations are pure and enforce non-overlap

The mutation layer SHALL provide pure functions to add, remove, retext, and re-range a volta, each
returning a new score without mutating its input.

Any mutation that would produce two overlapping volta ranges, or a range whose `startIndex` exceeds
its `endIndex`, SHALL be rejected — returning the input score unchanged plus a machine-readable
reason the UI can toast, matching how a rejected collapse reports itself.

A volta added without explicit text SHALL default its text to the ordinal following the count of
existing voltas.

#### Scenario: Add returns a new score
- **WHEN** a volta is added over measures 5-7
- **THEN** a new score object is returned carrying one more entry in `voltas`, and the input score's `voltas` array is untouched

#### Scenario: Overlap is rejected with a reason
- **WHEN** a volta is added over measures 6-9 while one already covers 5-7
- **THEN** the input score is returned unchanged together with a reason code identifying the overlap

#### Scenario: Inverted range is rejected
- **WHEN** a volta is set to a range whose `startIndex` is greater than its `endIndex`
- **THEN** the input score is returned unchanged with a reason code

#### Scenario: Default text follows the existing count
- **WHEN** a volta is added to a score already carrying two voltas, with no text supplied
- **THEN** its text is `3.`

### Requirement: Volta action resolution is shared by every entry point

The mutation layer SHALL expose a single resolver that turns the current score and editor state into
the volta action to perform: remove a specific volta, add one over a derived measure range, or do
nothing.

The resolver SHALL return "remove" when the cursor or selection lies inside an existing volta,
"add" otherwise, and "none" when there is neither a cursor nor a selection.

The measure range for an "add" SHALL be derived from the note selection — the lowest through highest
measure index containing a selected note — falling back to the cursor's measure index when there is
no selection. This mirrors how the collapse action derives its range, and it means no measure-range
selection primitive is introduced.

Every entry point — toolbar and keyboard — SHALL call this one resolver, so they cannot diverge.

#### Scenario: Range derived from a note selection
- **WHEN** the selection contains notes in measures 5 and 6
- **THEN** the resolver returns an add action over measures 5-6

#### Scenario: Range falls back to the cursor
- **WHEN** there is no selection and the cursor is in measure 5
- **THEN** the resolver returns an add action over measures 5-5

#### Scenario: Cursor inside a volta resolves to remove
- **WHEN** the cursor is in measure 6 and a volta covers measures 5-7
- **THEN** the resolver returns a remove action naming that volta

#### Scenario: Nothing selected resolves to none
- **WHEN** there is neither a cursor nor a selection
- **THEN** the resolver returns a none action

### Requirement: Repeat mark mutations preserve the superseded barline

The mutation layer SHALL provide pure setters for `repeatStart`, `repeatEnd`, and
`repetitionCount` on a measure's property entry.

Setting `repeatEnd` to true SHALL NOT clear, reset, or otherwise modify that entry's `barlineEnd`.
The barline value is superseded for rendering only; setting `repeatEnd` back to false SHALL leave
the original value in place and renderable again.

#### Scenario: Barline survives the repeat
- **WHEN** a measure with `barlineEnd: "double"` has `repeatEnd` set to true and then back to false
- **THEN** its `barlineEnd` is still `"double"` throughout

#### Scenario: Setters are pure
- **WHEN** `repeatStart` is set on a measure
- **THEN** a new score is returned and the input score's `measureProperties` array is untouched

### Requirement: Volta ranges shift with measure insert and delete

Volta ranges SHALL be maintained by the same shared index-bookkeeping helpers that already shift
`Score.lineBreaks`, `Score.pageBreaks`, and `Annotation.measureIndex`, rather than by separate
per-call-site logic.

On insert, a range boundary at or after the insertion point SHALL increment; a range containing the
insertion point therefore widens by one.

On delete, a range boundary after the deleted index SHALL decrement, a range containing the deleted
index SHALL narrow by one, and a range that would become empty SHALL be dropped entirely.

#### Scenario: Insert before a volta shifts it
- **WHEN** a measure is inserted at index 2 while a volta covers measures 5-7
- **THEN** the volta covers measures 6-8

#### Scenario: Insert inside a volta widens it
- **WHEN** a measure is inserted at index 6 while a volta covers measures 5-7
- **THEN** the volta covers measures 5-8 and its text is unchanged

#### Scenario: Delete inside a volta narrows it
- **WHEN** measure 6 is deleted while a volta covers measures 5-7
- **THEN** the volta covers measures 5-6

#### Scenario: Deleting a volta's only measure drops it
- **WHEN** measure 5 is deleted while a volta covers only measure 5
- **THEN** that volta is removed from `score.voltas` entirely

#### Scenario: Shift logic is shared, not duplicated
- **WHEN** volta ranges are shifted by an insert
- **THEN** the shift happens in the same helper that shifts line breaks, page breaks, and annotation measure indices

## MODIFIED Requirements

### Requirement: Duplicate-measure mutation
`duplicateMeasure(score, measureIndex)` SHALL return a new score with the measure column duplicated per the clipboard-editing capability (fresh IDs; lyrics, fully-inside slurs, anchored annotations copied) and all index bookkeeping shifted: a new entry inserted into `Score.measureProperties` at the insertion point, and `Score.lineBreaks`, `Score.pageBreaks`, `Annotation.measureIndex`, and `Score.voltas` range boundaries at or after the insertion point incremented by one. The shift bookkeeping SHALL be shared with the existing insert-measure mutation, not re-implemented.

The duplicated measure's property entry SHALL copy `barlineEnd` from the source measure and SHALL reset `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`, `repeatStart`, `repeatEnd`, and `repetitionCount` — key changes, meter changes, and repeat marks are point events belonging to the original measure, not to its copy.

Volta membership SHALL NOT be copied. A volta range changes only through the shared index bookkeeping above, exactly as an insert at the same point would change it — never because the duplicated measure was itself inside a volta.

No measure index field is repaired, because measure index is array position.

#### Scenario: Bookkeeping shift matches insert-measure
- **WHEN** `duplicateMeasure` inserts at index 4
- **THEN** the resulting `measureProperties`, `lineBreaks`, `pageBreaks`, annotation shifts, and volta range shifts are identical to what `insertMeasure` at index 4 would produce for the same score

#### Scenario: Duplicated measure does not repeat a key change
- **WHEN** measure 9 carries a key change and is duplicated
- **THEN** the new entry at index 10 has `keyChange: null`, and the original at index 9 keeps its key change

#### Scenario: Duplicated measure does not repeat a repeat mark
- **WHEN** measure 9 carries `repeatEnd` with `repetitionCount: 3` and is duplicated
- **THEN** the new entry at index 10 has `repeatEnd: false` and `repetitionCount: null`, and the original at index 9 keeps both

#### Scenario: Property list stays in step with the parts
- **WHEN** a measure is duplicated in a four-part score
- **THEN** every part gained one measure and `measureProperties.length` grew by exactly one
