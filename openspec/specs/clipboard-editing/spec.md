# clipboard-editing Specification

## Purpose
TBD - created by archiving change m7-layout-editing-conveniences. Update Purpose after archive.

## Requirements

### Requirement: Clipboard payload is self-contained and full-fidelity
The clipboard SHALL store a `ClipboardPayload` containing:
- `schemaVersion` (starts at `1`),
- the ordered run of copied `Note` objects with all properties (pitch, octave, duration, accidental, articulations, `tied`, `type`, `tuplet`), keeping their original IDs as internal cross-references,
- every `Slur` whose start and end notes are both inside the run,
- every `Annotation` anchored to a note inside the run (type, value, italic, anchor note ID, measure offset relative to the run start),
- every lyric syllable attached to a note inside the run, tagged with its verse index,
- the total tick length of the run.

Slurs partially overlapping the run SHALL be excluded. System annotations (`partId: null`) SHALL be excluded.

#### Scenario: Copy captures notes with attachments
- **WHEN** the user copies a selection of notes that carry a slur fully inside the range, a part-anchored dynamic on the first note, and verse-1 syllables
- **THEN** the payload contains the notes, that slur, that annotation, and those syllables with verse index 1

#### Scenario: Partially covered slur is excluded
- **WHEN** the user copies a range where a slur starts inside the range but ends outside it
- **THEN** the payload contains the notes but not that slur

### Requirement: Copy auto-expands to whole tuplet groups and note+dot runs
On `Ctrl+C` and `Ctrl+X`, the effective range SHALL be widened outward until:
- no tuplet group is split (all members from `position` start to end are included), and
- no `type: "dot"` note is separated from its head note (the head and all its trailing dots are included together).

The visual selection in `editorState` SHALL be updated to the expanded range so the user sees what was actually copied.

#### Scenario: Selection ending mid-tuplet expands
- **WHEN** the user copies a selection whose last note is the middle member of a triplet
- **THEN** the effective range extends through the triplet's end member, the payload contains the whole triplet, and the on-screen selection now highlights the full triplet

#### Scenario: Selection starting on mid-tuplet expands
- **WHEN** the user copies a selection whose first note is the middle member of a triplet
- **THEN** the effective range extends backward to include the triplet's start member, the payload contains the whole triplet, and the on-screen selection now highlights the full triplet

#### Scenario: Selection starting on a dot expands
- **WHEN** the user copies a selection whose first note is a `type: "dot"` note
- **THEN** the effective range extends backward to include the dot's head note

### Requirement: Paste overwrites from the cursor using entry-engine rules
`Ctrl+V` SHALL write the payload's notes forward from the cursor position, consuming the payload's total tick length using the same greedy-consume rules as note entry: existing notes/rests at the target are replaced or split, measure boundaries are crossed, and measures are auto-appended at score end if needed. Payload durations are preserved verbatim (no re-quantization). All payload note IDs SHALL be remapped to fresh IDs, and payload slur endpoints, annotation anchors, and syllable slots SHALL be rewritten through the same ID map. The paste SHALL be a single undo step and the cursor SHALL land after the pasted run.

A tuplet group in the payload is written as an atomic unit; if the target position cannot legally hold the group under the entry engine's existing tuplet rules, the paste SHALL be rejected with a user-visible toast and a console log, leaving the score unchanged.

#### Scenario: Paste replaces target content
- **WHEN** the user pastes a 6-tick-beat run at a cursor position occupied by rests and notes
- **THEN** the pasted notes replace exactly that tick extent, subsequent notes are untouched, and every measure still sums to its expected tick total

#### Scenario: Paste at score end auto-appends
- **WHEN** the payload is longer than the remaining ticks in the score
- **THEN** rest-filled measures are appended (matching the effective time signature) until the payload fits

#### Scenario: Impossible tuplet placement is rejected
- **WHEN** a payload tuplet group cannot be placed contiguously at the target under the entry engine's tuplet rules
- **THEN** the score is unchanged and a toast explains the rejection

### Requirement: Paste cleans up target-side attachments before attaching payload ones
Before attaching the payload's slurs, annotations, and lyrics, paste SHALL detach the target side: slurs with either endpoint among the consumed notes are removed, annotations anchored to consumed notes are removed, and lyric syllables on consumed notes are cleared. Payload syllables land at the same verse index in the target part, lazily creating missing verses.

#### Scenario: Target slur over the overwritten range is removed
- **WHEN** the paste range consumes a note that is the endpoint of an existing slur
- **THEN** that slur is removed from `score.slurs`

#### Scenario: Verse is lazily created
- **WHEN** the payload contains verse-2 syllables and the target part has only one verse
- **THEN** verse 2 is created on the target part and the syllables land there

### Requirement: Cut is copy plus delete-to-rest in one undo step
`Ctrl+X` SHALL populate the clipboard exactly as copy does (including auto-expansion), then replace every note in the expanded range with rests using the existing delete-to-rest behavior, detaching the range's slurs/annotations/syllables. Cut SHALL be a single undo step.

#### Scenario: Cut leaves rests and captures payload
- **WHEN** the user cuts a selection
- **THEN** the clipboard holds the full-fidelity payload and the selected range now contains rests of equivalent tick total

### Requirement: Internal clipboard with best-effort system mirror
The internal clipboard SHALL be the source of truth, stored outside the Zustand score state so clipboard operations create no undo entries. On copy/cut the payload SHALL also be written to the system clipboard as JSON, best-effort. On paste, the internal clipboard SHALL be used first; if empty, the system clipboard is read and parsed only when it contains a `schemaVersion`-tagged payload. Every deviation (permission denied, unparseable or foreign clipboard content, mirror write failure) SHALL be logged to the console and surfaced with a toast; no clipboard feature may hard-fail on mirror errors.

#### Scenario: Mirror failure does not break copy
- **WHEN** `navigator.clipboard.writeText` rejects (permission denied)
- **THEN** the internal clipboard still holds the payload, a console warning is logged, a toast informs the user, and a subsequent paste works

#### Scenario: Foreign system clipboard content is ignored gracefully
- **WHEN** the internal clipboard is empty and the system clipboard holds non-payload text
- **THEN** paste does nothing to the score and a toast explains that no score clipboard data is available

### Requirement: Select all notes in the current part
`Ctrl+A` SHALL select the entire note sequence (voice 1, all measures) of the cursor's part, with the selection anchor at the first note and the cursor at the last note. The browser's default select-all SHALL be prevented. The selection stays within the single-part contiguous selection model.

#### Scenario: Select all in cursor part
- **WHEN** the user presses `Ctrl+A` with the cursor in the Alto part
- **THEN** every Alto note across all measures is in `editorState.selection` and other parts are unaffected

### Requirement: Duplicate measure column
`Ctrl+D` SHALL insert, immediately after the cursor's measure, a duplicate of that measure column across all parts: notes with fresh IDs, `barlineEnd`, lyric syllables, slurs fully inside the measure, and annotations anchored in the measure (all references remapped to the fresh note IDs). `keyChange`, `timeSignatureChange` and `partialLength` SHALL NOT be copied. A duplicate of a partial bar is therefore an ordinary bar holding the partial bar's notes, flagged as incomplete until the user fills it. All subsequent measure indices, `Score.lineBreaks` entries, and annotation measure anchors SHALL shift by one. The browser's default bookmark shortcut SHALL be prevented.

#### Scenario: Duplicate copies content but not point events
- **WHEN** the user presses `Ctrl+D` on a measure carrying notes, lyrics, an internal slur, a part-anchored dynamic, and a `keyChange`
- **THEN** the inserted measure has all of these except the `keyChange`, and no duplicated element shares a note ID with the original

#### Scenario: Later line breaks shift
- **WHEN** a forced line break exists before measure 8 and the user duplicates measure 3
- **THEN** the line break entry now points at measure 9

#### Scenario: Duplicating the pickup gives an ordinary bar
- **WHEN** bar 0 has `partialLength: {2,4}` holding two quarter notes and the user presses `Ctrl+D` on it
- **THEN** the new bar 1 has the two notes, `partialLength: null`, and the incomplete-measure flag; bar 0 is unchanged

### Requirement: Lyrics-only clipboard

The editor SHALL keep a lyric clipboard separate from the note clipboard; neither overwrites the other. In lyrics mode, `Ctrl+C` SHALL copy the active verse over the range selection (or the cursor slot) as an ordered list, one entry per slot. `Ctrl+X` copies, then clears that range as a range clear does. Like the note clipboard, it is held outside the score, so copying creates no undo entry.

#### Scenario: Lyric copy leaves the note clipboard alone

- **WHEN** the user copies notes in select mode, then copies a lyric range in lyrics mode, then pastes in select mode
- **THEN** the notes copied earlier are pasted

#### Scenario: Copy records gaps and connector-only markers

- **WHEN** the copied range is four slots: `"A-"`, an empty hyphen marker, no syllable, and `"grace"`
- **THEN** the lyric clipboard holds four entries in that order, the third being an empty slot

### Requirement: Lyric paste maps slot for slot

`Ctrl+V` in lyrics mode SHALL write the lyric clipboard onto the active verse starting at the cursor slot, one clipboard entry per slot, every slot counted (rests and dots included). An entry with a syllable (including an empty hyphen/extend marker) overwrites the target slot. An empty entry clears it. Paste SHALL stop at the part's last slot without adding measures. It never changes notes, and it is one undo step.

#### Scenario: Paste onto another part's verse

- **WHEN** a four-slot range of Soprano verse 1 is copied and pasted at Alto measure 1 slot 1 with Alto verse 1 active
- **THEN** Alto's first four slots in verse 1 receive the four entries in order, and Alto's notes are unchanged

#### Scenario: An empty entry clears the target

- **WHEN** the clipboard's second entry is empty and the target's second slot already has `"la"`
- **THEN** after paste the target's second slot has no syllable

#### Scenario: Paste stops at the end of the part

- **WHEN** a six-entry clipboard is pasted three slots before the part's last slot
- **THEN** only the first three entries are written, no measure is appended, and the cursor lands on the last slot written
