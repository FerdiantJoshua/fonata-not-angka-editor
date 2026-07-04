# score-mutations Delta Spec (m6-multi-voice)

## ADDED Requirements

### Requirement: Part management mutations

`src/model/mutations.ts` SHALL provide pure part-management functions following the established `(score, …) → result` convention (no store access, no React):

- `addPart(score) → { score, newPartId }` — appends a new part per the part-management capability spec: measure skeleton cloned from `score.parts[0]` (copying `index`, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`; fresh rest-filled notes with fresh IDs), name = first unused of `S`, `A`, `T`, `B`, `Dsc.` then `V<n>`, matching voice color when applicable. No part-count cap.
- `removePart(score, partId, editorState) → { score, editorState }` — removes the part plus its slurs and its part-anchored annotations (system `partId: null` annotations untouched), and returns repaired editor-state fields (`cursorPosition`, `activePart` moved to the nearest surviving visible part with clamped indices; `selection`/`selectionAnchor` cleared when they referenced the removed part). When `partId` is the only part, the function SHALL return the input unchanged.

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
