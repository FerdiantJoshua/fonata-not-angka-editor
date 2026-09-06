## MODIFIED Requirements

### Requirement: Key change is set on the measure, not as an annotation

The mutation layer SHALL provide a function to set or clear the key change for a given
measure index across the score. The value written is the `KeyChange` object `{ key, tonicMode }`
(see score-data-model) — the tonic mode is part of the change itself. Setting a key change SHALL
write only `Score.measureProperties[measureIndex].keyChange`: it SHALL NOT add anything to
`score.annotations`, SHALL NOT modify `Score.tonicMode`, and SHALL NOT modify any `Part`.

The same applies to setting or clearing a measure's time signature change: it writes the single
entry at `Score.measureProperties[measureIndex].timeSignatureChange` and touches no part.

Neither mutation fans out across parts. The cross-part agreement these functions previously
maintained by writing an identical value into every part is now a property of the data model
itself.

#### Scenario: Set a key change on a measure

- **WHEN** a key change of `{ key: "Db", tonicMode: "do" }` is set at measure index 9
- **THEN** `score.measureProperties[9].keyChange` holds that object, `score.parts` is unchanged, and `score.annotations` is unchanged

#### Scenario: Clear a key change

- **WHEN** a key change is cleared at a measure that had one
- **THEN** `score.measureProperties[<that index>].keyChange` becomes `null`

#### Scenario: Score-level tonic mode is never touched

- **WHEN** a key change with `tonicMode: "la"` is set on a score whose `tonicMode` is `"do"`
- **THEN** `Score.tonicMode` remains `"do"` and the header key line is unaffected

#### Scenario: Setting a meter change touches no part

- **WHEN** a time signature change of 3/4 is set at measure index 5 of a four-part score
- **THEN** `score.measureProperties[5].timeSignatureChange` holds `{ numerator: 3, denominator: 4 }` and every `Part` is referentially unchanged

### Requirement: Part management mutations

`src/model/mutations.ts` SHALL provide pure part-management functions following the established `(score, …) → result` convention (no store access, no React):

- `addPart(score) → { score, newPartId }` — appends a new part per the part-management capability spec: measures matching the existing measure count, each containing fresh rest-filled notes with fresh IDs. No measure attributes are copied from any existing part, because they are not stored per part. Name = first unused of `S`, `A`, `T`, `B`, `Dsc.` then `V<n>`, matching voice color when applicable. No part-count cap.
- `removePart(score, partId, editorState) → { score, editorState }` — removes the part plus its slurs and its part-anchored annotations (system `partId: null` annotations untouched), and returns repaired editor-state fields (`cursorPosition`, `activePart` moved to the nearest surviving visible part with clamped indices; `selection`/`selectionAnchor` cleared when they referenced the removed part). When `partId` is the only part, the function SHALL return the input unchanged.

Neither function SHALL modify `Score.measureProperties`: adding or removing a part changes how many parts observe a measure's attributes, never the attributes themselves.

`src/App.tsx` voice handlers SHALL delegate to these mutations instead of constructing or filtering parts inline.

#### Scenario: addPart is pure

- **WHEN** `addPart(score)` is called
- **THEN** the input score object is not mutated and the returned score is a new object containing one additional part

#### Scenario: removePart cleans slurs and annotations

- **WHEN** `removePart(score, altoId, editorState)` is called and Alto carries 2 slurs and 1 annotation
- **THEN** the returned score has no slur or annotation with `partId === altoId`, and system annotations are unchanged

#### Scenario: removePart repairs the cursor

- **WHEN** the cursor is on the removed part
- **THEN** the returned editor-state fields place the cursor on a surviving visible part at the same measure index with the note index clamped

#### Scenario: Removing the sole part is a no-op

- **WHEN** `removePart` is called on a single-part score
- **THEN** the returned score and editor state equal the inputs

#### Scenario: Part mutations leave measure properties untouched

- **WHEN** `addPart` or `removePart` is called on a score with key changes and collapsed blocks
- **THEN** `score.measureProperties` is referentially unchanged and its length still equals every surviving part's measure count

### Requirement: Duplicate-measure mutation
`duplicateMeasure(score, measureIndex)` SHALL return a new score with the measure column duplicated per the clipboard-editing capability (fresh IDs; lyrics, fully-inside slurs, anchored annotations copied) and all index bookkeeping shifted: a new entry inserted into `Score.measureProperties` at the insertion point, and `Score.lineBreaks`, `Score.pageBreaks`, and `Annotation.measureIndex` values at or after the insertion point incremented by one. The shift bookkeeping SHALL be shared with the existing insert-measure mutation, not re-implemented.

The duplicated measure's property entry SHALL copy `barlineEnd` from the source measure and SHALL reset `keyChange`, `timeSignatureChange`, `collapsed`, and `collapseGroupSize` — key and meter changes are point events belonging to the original measure, not to its copy.

No measure index field is repaired, because measure index is array position.

#### Scenario: Bookkeeping shift matches insert-measure
- **WHEN** `duplicateMeasure` inserts at index 4
- **THEN** the resulting `measureProperties`, `lineBreaks`, `pageBreaks`, and annotation shifts are identical to what `insertMeasure` at index 4 would produce for the same score

#### Scenario: Duplicated measure does not repeat a key change
- **WHEN** measure 9 carries a key change and is duplicated
- **THEN** the new entry at index 10 has `keyChange: null`, and the original at index 9 keeps its key change

#### Scenario: Property list stays in step with the parts
- **WHEN** a measure is duplicated in a four-part score
- **THEN** every part gained one measure and `measureProperties.length` grew by exactly one

### Requirement: Effective tonic mode accessor

The accessor layer SHALL provide `effectiveTonicMode(score, measureIndex): TonicMode` — a single forward walk over the `keyChange` marks in `Score.measureProperties` from measure 0, returning the `tonicMode` of the nearest key change at or before the given measure, falling back to `Score.tonicMode` when none precedes it. The key-change dialog seeds its tonic-mode selector from this accessor.

The accessor SHALL NOT consult any `Part`. It previously walked `score.parts[0]` as a score-wide stand-in; the marks it reads now have a single home.

#### Scenario: Falls back to the score tonic mode

- **WHEN** no measure at or before index 5 carries a `keyChange`
- **THEN** `effectiveTonicMode(score, 5)` returns `score.tonicMode`

#### Scenario: Nearest preceding change wins

- **WHEN** measure 9 carries `keyChange: { key: "Db", tonicMode: "la" }` and no later change exists
- **THEN** `effectiveTonicMode(score, 15)` returns `"la"`

#### Scenario: Result does not depend on part visibility or order

- **WHEN** `effectiveTonicMode` is called on a score whose first part is hidden, or whose parts have been reordered
- **THEN** the returned tonic mode is identical to the result before that change
