## ADDED Requirements

### Requirement: Selection range helpers

The mutations module SHALL export helper functions for building and updating the selection range:

- `resolveNoteSequence(score, partId, voice) → string[]` — returns an ordered flat list of note IDs for the given part and voice across all measures. Used to compute the in-range IDs between anchor and cursor.
- `extendSelection(score, editorState, direction: "left" | "right") → Partial<EditorState>` — moves the cursor one note in the given direction (within the same part+voice) and returns the updated `cursorPosition` and `selection` fields. If no anchor exists, sets the anchor to the current cursor first.
- `collapseSelection(editorState) → Partial<EditorState>` — clears `selectionAnchor` to `null` and `selection` to `null`.

These functions follow the same purity rule as all mutations: they do not mutate inputs and do not touch the store.

#### Scenario: resolveNoteSequence returns ordered IDs

- **WHEN** `resolveNoteSequence` is called for a part with 3 measures of 4 notes each
- **THEN** it returns an array of 12 note IDs in measure order, left to right

#### Scenario: extendSelection sets the anchor on first call

- **WHEN** `extendSelection` is called with no anchor active
- **THEN** the returned patch sets `selectionAnchor` to the current cursor position before moving the cursor

#### Scenario: collapseSelection clears both anchor and range

- **WHEN** `collapseSelection` is called with an active selection
- **THEN** the returned patch has `selectionAnchor: null` and `selection: null`

### Requirement: Slur mutation — toggleSlurOnSelection

`toggleSlurOnSelection(score, selection, partId) → { score }` SHALL add or remove a slur over the given selection following the toggle-off rule:

1. Trim the selection array to remove leading and trailing entries whose `type` is not `"note"` (skip `"rest"` and `"dot"`).
2. If fewer than 2 `type:"note"` entries remain after trimming → return `{ score }` unchanged (no-op).
3. The `startNoteId` is the first remaining note ID; `endNoteId` is the last.
4. If every note in the trimmed range is contained within an existing `Slur` on `partId` (i.e., the note falls between `slur.startNoteId` and `slur.endNoteId` in the part's note sequence) → remove that slur from `score.slurs`.
5. Otherwise → append a new `Slur { id: uuid(), partId, startNoteId, endNoteId, direction: "above" }` to `score.slurs`.

The function is pure: it returns a new `Score` object. It does not update `editorState`.

#### Scenario: Creates a slur when no existing slur covers the selection

- **WHEN** `toggleSlurOnSelection` is called with 3 selected notes and no overlapping slur
- **THEN** the returned score has a new `Slur` from the first to the last note

#### Scenario: Removes an existing slur when all notes are covered

- **WHEN** every note in the selection already falls within an existing `Slur` on the same part
- **THEN** the returned score has that slur removed from `score.slurs`

#### Scenario: Rests at the edges are trimmed before creation

- **WHEN** the selection is `[restA, noteB, noteC, restD]`
- **THEN** the new slur spans from `noteB.id` to `noteC.id`, excluding the bounding rests

#### Scenario: Selection of only rests is a no-op

- **WHEN** the selection contains no `type:"note"` entries
- **THEN** `toggleSlurOnSelection` returns the same score unchanged

#### Scenario: Single note after trimming is a no-op

- **WHEN** the selection trims to exactly one `type:"note"`
- **THEN** `toggleSlurOnSelection` returns the same score unchanged
