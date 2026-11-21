# score-mutations Specification

## Purpose
Specifies all pure score mutation functions: note entry (replace/consume/expand), dot insertion, delete-to-rest, cursor navigation, measure insert/delete, accidental/articulation/tie/octave toggles, selection range helpers, and slur toggle. Added in M2b; extended with selection and slur mutations in M3.

## Requirements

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

Deleting SHALL also remove everything attached to the deleted note: its lyric syllables in every verse, any slur that starts or ends on it, and any annotation anchored to it or ending on it — the same cleanup cut performs. Nothing may be left pointing at a note that no longer exists.

Delete SHALL also act on a **range**. When a range selection exists, every selected element becomes a same-duration rest, with the same cleanup, in one undo step. A selection that covers only part of a tuplet group or a note+dot run is first expanded to the whole group, exactly as copy expands it. Afterwards the selection is cleared and the cursor sits on the first rest of the range.

#### Scenario: Delete a note leaves a same-duration rest

- **WHEN** the cursor is on an eighth note and the user presses Delete
- **THEN** that element becomes an eighth rest and the cursor stays on it

#### Scenario: Delete a dot leaves a same-duration rest

- **WHEN** the cursor is on a `type: "dot"` of duration quarter and the user presses Backspace
- **THEN** that element becomes a quarter rest and the cursor stays on it

#### Scenario: Delete removes the note's attachments

- **WHEN** the cursor is on a note that carries a verse-1 syllable, starts a slur, and anchors a `mf` dynamic, and the user presses Delete
- **THEN** the note becomes a rest, and the syllable, the slur and the dynamic are all removed from the score

#### Scenario: Delete a range in one step

- **WHEN** four notes spanning two measures are selected and the user presses Delete
- **THEN** all four become same-duration rests, their attachments are removed, the selection is cleared, the cursor sits on the first of them, and a single undo restores all four

#### Scenario: Range delete expands a partial tuplet

- **WHEN** the selection covers two notes of a three-note triplet and the user presses Backspace
- **THEN** the whole triplet group is replaced with rests, not just the two selected notes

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
- `deleteMeasureAtCursor` SHALL keep index-anchored score data consistent with the shortened measure array, symmetric with the insert path's index shifting:
  - Every `Score.lineBreaks` entry greater than the deleted measure index SHALL be decremented by one; an entry equal to the deleted index SHALL be removed.
  - Every `Annotation.measureIndex` greater than the deleted measure index SHALL be decremented by one; an annotation whose `measureIndex` equals the deleted index SHALL be removed (its anchor measure no longer exists).
  - Every slur, annotation, and lyric syllable referencing a note ID belonging to the deleted measure (in any part) SHALL be detached, leaving no orphaned references in the model.

#### Scenario: Insert measure after cursor

- **WHEN** `insertMeasureAfterCursor` is called
- **THEN** a new pre-populated measure appears immediately after the current one and the cursor moves to its first note

#### Scenario: Delete non-empty measure requires confirmation

- **WHEN** `deleteMeasureAtCursor` targets a measure containing a non-rest note
- **THEN** the deletion proceeds only after user confirmation

#### Scenario: Deleting a measure shifts later annotation anchors

- **WHEN** an annotation is anchored at `measureIndex: 8` and `deleteMeasureAtCursor` removes measure 5
- **THEN** the annotation's `measureIndex` becomes 7, so annotation-mode slot matching (`findAnnotationAtSlot`) and layout band reservation continue to agree with the annotation's note position

#### Scenario: Deleting a measure shifts later line breaks

- **WHEN** `Score.lineBreaks` contains `[5, 9]` and `deleteMeasureAtCursor` removes measure 5
- **THEN** the resulting `lineBreaks` is `[8]` — the break at the deleted measure is dropped and the later break is decremented

#### Scenario: Deleting a measure detaches references to its notes

- **WHEN** a slur endpoint, a note-anchored annotation, or a lyric syllable references a note inside the deleted measure
- **THEN** that slur, annotation, or syllable entry is removed from the score along with the measure, leaving no orphaned note-ID references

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

### Requirement: All-slots sequence helper

The mutations module SHALL export `resolveSlotSequence(score, partId, voice) → string[]` returning an ordered flat list of **every** slot's note ID for the given part and voice across all measures, including `type: "rest"` and `type: "dot"` notes. This sequence drives lyric-cursor advancement (which stops on every slot) and connector resolution (finding the next sung syllable). It is distinct from `resolveNoteSequence`, which is used for slur range selection.

The function follows the same purity rule as all mutations: it does not mutate inputs and does not touch the store.

#### Scenario: resolveSlotSequence includes rests and dots

- **WHEN** a part has a measure containing a note, a rest, and a dot
- **THEN** `resolveSlotSequence` returns all three IDs in left-to-right order

### Requirement: Lyric verse mutations

The mutations module SHALL export pure functions for managing a part's `lyricLines`:

- `ensureFirstVerse(score, partId) → { score, verseIndex }` — if the part has no `lyricLines`, append `LyricLine { verseNumber: 1, syllables: {} }`; return the index of the first verse (existing or newly created).
- `addVerse(score, partId) → { score, verseIndex }` — append a new empty `LyricLine` with the next `verseNumber`; return its index.
- `removeVerse(score, partId, verseIndex) → { score }` — remove the verse at the given index; remaining verses keep their relative order and `verseNumber` values are renumbered to stay contiguous from 1.

#### Scenario: ensureFirstVerse creates verse 1 when absent

- **WHEN** `ensureFirstVerse` is called on a part with `lyricLines: []`
- **THEN** the returned score's part has one `LyricLine` with `verseNumber: 1` and `verseIndex` is `0`

#### Scenario: addVerse appends with the next verse number

- **WHEN** `addVerse` is called on a part that already has verses 1 and 2
- **THEN** a third `LyricLine` with `verseNumber: 3` is appended and its index is returned

#### Scenario: removeVerse renumbers remaining verses

- **WHEN** `removeVerse` removes verse 1 of a part that had verses 1, 2, 3
- **THEN** the two remaining verses are renumbered to `verseNumber` 1 and 2

### Requirement: Syllable write mutation

The mutations module SHALL export `setSyllable(score, partId, verseIndex, noteId, text, connector) → { score }` which writes (or overwrites) the `Syllable` for `noteId` in the given verse. Writing an empty `text` with `connector: "extend"` SHALL store a melisma-continuation syllable `{ text: "", connector: "extend" }`. Writing an empty `text` with `connector: "none"` SHALL remove any existing syllable for that note in the verse.

This is the single commit path used by lyrics-mode commit-and-advance; it produces exactly one undo step per commit.

#### Scenario: setSyllable stores text and connector

- **WHEN** `setSyllable(score, partId, 0, noteId, "do", "hyphen")` is called
- **THEN** the verse's `syllables[noteId]` becomes `{ text: "do", connector: "hyphen" }`

#### Scenario: Empty text with none connector clears the syllable

- **WHEN** `setSyllable(score, partId, 0, noteId, "", "none")` is called on a note that had a syllable
- **THEN** the verse's `syllables` no longer contains an entry for `noteId`

#### Scenario: Empty text with extend connector stores a melisma continuation

- **WHEN** `setSyllable(score, partId, 0, noteId, "", "extend")` is called
- **THEN** the verse's `syllables[noteId]` becomes `{ text: "", connector: "extend" }`

### Requirement: Lyric cursor advancement helper

The mutations module SHALL export `lyricCursorStep(score, cursorPosition, direction: "next" | "prev") → CursorPosition` which returns the cursor position one slot forward or backward in the part's `resolveSlotSequence`, stopping on every slot (notes, rests, dots). At the sequence boundary it SHALL return the same (clamped) position — no wrap and no auto-append.

#### Scenario: Step advances over a rest

- **WHEN** `lyricCursorStep` is called with `direction: "next"` and the next slot is a rest
- **THEN** the returned position points at that rest slot

#### Scenario: Step clamps at the end of the part

- **WHEN** `lyricCursorStep` is called with `direction: "next"` on the last slot of the part
- **THEN** the returned position is unchanged (clamped to the last slot)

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

### Requirement: Line-break and collapse mutations
`toggleLineBreak(score, measureIndex)`, `collapseMeasures(score, startIndex, count)`, and `expandMeasures(score, startIndex)` SHALL be pure mutations implementing the layout-control and multi-rest-collapse capabilities, including the all-rest column precondition check (rejection returns the input score unchanged plus a machine-readable reason for the caller to toast).

#### Scenario: Rejected collapse returns reason
- **WHEN** `collapseMeasures` is called on a range where a part has notes
- **THEN** the returned score is the input score and the result carries a reason code the UI can display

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

### Requirement: Range octave shift

A pure mutation SHALL shift every note of a selected range by +1 or −1 octave, keeping each note's degree and accidental. It SHALL move each note's split pitches by the same amount. Rests and sustain dots SHALL be left as they are. It SHALL be one undo step.

#### Scenario: Range moves rigidly

- **WHEN** a range holds `5` (0 dots), `1` (1 dot above) and `3` (1 dot below), and it is lowered by one octave
- **THEN** they become `5` with 1 dot below, `1` with 0 dots and `3` with 2 dots below

#### Scenario: Divisi moves with its host

- **WHEN** a range note has a voice line 2 pitch at octave 0 and the range is raised
- **THEN** the host and the voice line 2 pitch both gain one octave

### Requirement: Range octave shift stops at the dot limit

The range shift SHALL be rejected, with no note changed and a message returned, when any note in the range that is within ±4 dots would leave that range. A note already beyond ±4 dots SHALL move freely, in either direction, and never blocks the shift.

#### Scenario: Shift blocked at the limit

- **WHEN** a range holds a note with 4 dots above and it is raised
- **THEN** the score is unchanged and the result carries a rejection message

#### Scenario: Out-of-range note moves back

- **WHEN** a range holds an imported note with 6 dots above and the rest within limits, and it is lowered
- **THEN** that note goes to 5 dots above and every other note drops one octave

### Requirement: Single-note octave shift never pulls a note toward the limit

The single-note octave toggle SHALL clamp a note within ±4 dots to ±4, as before. A note already beyond ±4 dots SHALL move by one octave in the requested direction and SHALL NOT be set to the limit. The same rule SHALL apply to the octave of a split pitch on voice line 2 or 3.

#### Scenario: Raising a note above the limit

- **WHEN** the cursor note has 6 dots above and the user raises its octave
- **THEN** it has 7 dots above, not 4

#### Scenario: Lowering a note above the limit

- **WHEN** the cursor note has 6 dots above and the user lowers its octave
- **THEN** it has 5 dots above

#### Scenario: Normal clamp unchanged

- **WHEN** the cursor note has 4 dots above and the user raises its octave
- **THEN** it stays at 4 dots above
