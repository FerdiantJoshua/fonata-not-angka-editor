# score-mutations (delta)

## ADDED Requirements

### Requirement: Clipboard mutations are pure and share one ID-remap helper
The clipboard operations SHALL be implemented as pure functions in `src/model/mutations.ts` (plus a payload module `src/model/clipboard.ts` for the storage singleton):
- `normalizeSelectionForClipboard(score, selection)` — returns the auto-expanded note-ID range (whole tuplet groups, whole note+dot runs),
- `buildClipboardPayload(score, expandedRange)` — returns the full-fidelity `ClipboardPayload`,
- `pasteAtCursor(score, cursor, payload)` — returns `{ score, newCursor }`, implementing overwrite-from-cursor per the clipboard-editing capability,
- `cutSelection(score, selection)` — returns `{ score, payload, newCursor }`.

A single `remapIds(payload)` helper SHALL generate fresh IDs and rewrite all internal references; both `pasteAtCursor` and `duplicateMeasure` SHALL use it. A single `detachNotes(score, noteIds)` helper SHALL centralize removal of slurs, annotations, and lyric syllables referencing a set of notes; paste target-cleanup and cut SHALL both use it.

#### Scenario: Purity
- **WHEN** any clipboard mutation runs
- **THEN** the input `score` object is not mutated and a new score object is returned

#### Scenario: Shared remap produces no ID collisions
- **WHEN** the same payload is pasted twice
- **THEN** the two pasted runs share no note, slur, or annotation IDs with each other or with the payload

### Requirement: Duplicate-measure mutation
`duplicateMeasure(score, measureIndex)` SHALL return a new score with the measure column duplicated per the clipboard-editing capability (fresh IDs; `barlineEnd`, lyrics, fully-inside slurs, anchored annotations copied; `keyChange`/`timeSignatureChange` excluded) and all index bookkeeping shifted: `Measure.index` values, `Score.lineBreaks` entries, and `Annotation.anchor.measureIndex` values at or after the insertion point increment by one. The shift bookkeeping SHALL be shared with the existing insert-measure mutation, not re-implemented.

#### Scenario: Bookkeeping shift matches insert-measure
- **WHEN** `duplicateMeasure` inserts at index 4
- **THEN** the resulting index/lineBreaks/annotation shifts are identical to what `insertMeasure` at index 4 would produce for the same score

### Requirement: Line-break and collapse mutations
`toggleLineBreak(score, measureIndex)`, `collapseMeasures(score, startIndex, count)`, and `expandMeasures(score, startIndex)` SHALL be pure mutations implementing the layout-control and multi-rest-collapse capabilities, including the all-rest column precondition check (rejection returns the input score unchanged plus a machine-readable reason for the caller to toast).

#### Scenario: Rejected collapse returns reason
- **WHEN** `collapseMeasures` is called on a range where a part has notes
- **THEN** the returned score is the input score and the result carries a reason code the UI can display
