# editor-state-management — Delta Spec

## MODIFIED Requirements

### Requirement: Editor state shape

`editorState` SHALL contain at least the following fields:

- `mode: "select" | "input" | "lyrics" | "annotation"` — whether keystrokes select, enter notes, build syllable text, or place/edit annotations.
- `cursorPosition: { partId: string, measureIndex: number, noteIndex: number } | null` — the active input position, addressed by index into `Measure.notes`. In `lyrics` mode this same field locates the slot under the lyric cursor; in `annotation` mode it locates the slot under the annotation cursor.
- `selectionAnchor: CursorPosition | null` — the fixed anchor for range selection. Set to the current `cursorPosition` on the first `Shift+arrow` press; cleared to `null` when the selection is collapsed.
- `selection: string[] | null` — all note IDs in the current contiguous range `[anchor .. cursor]`, inclusive. `null` when no range selection is active. This field represents a full in-range set of note IDs, not just a single selected ID.
- `activeDuration: Duration` — the sticky duration mode.
- `activeOctaveShift: number` — sticky octave offset applied to the next entered note.
- `activePart: string | null` — which part row currently has keyboard focus. Kept in sync with `cursorPosition.partId` by every cursor-moving action (arrow/Tab navigation, note clicks, mode-entry placement) in addition to explicit voice-panel selection; it drives the active-voice highlight bar on the canvas.
- `activeLyricLine: number` — index into the active part's `lyricLines` for lyrics-mode editing. Clamped to the part's verse count when the lyric cursor moves to another part.
- `lyricDraft: string` — the in-progress syllable text being typed in lyrics mode. It lives in `editorState`, NOT in `score`, so per-keystroke edits create no undo history; it is committed into `Syllable.text` only on a commit-and-advance or on exit.
- `selectedAnnotationId: string | null` — the id of the annotation currently selected for editing or deletion in `annotation` mode. It lives in `editorState`, NOT in `score`, so selecting an annotation creates no undo entry; only the underlying create/update/delete of `score.annotations` is undoable.

`editorState` SHALL NOT carry `activeAccidental` or `activeArticulations` fields. Accidentals and articulations are never pre-armed for the next entered note — they are per-note properties applied to existing notes via the per-note toggle mutations (keyboard shortcuts, toolbar, or properties panel). The single source of truth for a note's accidental and articulations is the note itself.

#### Scenario: Cursor position addresses a note by index

- **WHEN** `cursorPosition` is non-null
- **THEN** it identifies a note via `{ partId, measureIndex, noteIndex }`, where `noteIndex` is an index into that measure's `notes` array

#### Scenario: selectionAnchor is null when no selection is active

- **WHEN** the editor has only a cursor (no range selection)
- **THEN** `editorState.selectionAnchor` is `null` and `editorState.selection` is `null`

#### Scenario: selectionAnchor is set on first Shift+arrow

- **WHEN** a `Shift+→` keypress begins a range selection
- **THEN** `editorState.selectionAnchor` is set to the cursor position that was active before the arrow move

#### Scenario: selection holds all in-range note IDs

- **WHEN** a range selection spans 4 notes from anchor to cursor
- **THEN** `editorState.selection` is an array of those 4 note IDs in order

#### Scenario: Plain arrow collapses both anchor and selection

- **WHEN** a range selection is active and the user presses `→` without Shift
- **THEN** `editorState.selectionAnchor` becomes `null` and `editorState.selection` becomes `null`

#### Scenario: lyricDraft is editor state, not score state

- **WHEN** the user types characters into a syllable in lyrics mode
- **THEN** `editorState.lyricDraft` updates per keystroke while `score` is unchanged, so the undo history records no per-keystroke entries

#### Scenario: activeLyricLine selects the verse being edited

- **WHEN** the active part has 2 verses and `editorState.activeLyricLine` is `1`
- **THEN** lyrics-mode edits write to the part's second `LyricLine`

#### Scenario: annotation mode is a distinct mode

- **WHEN** the user presses `Ctrl+Alt+K`
- **THEN** `editorState.mode` becomes `"annotation"` and keystrokes are routed to the annotation-mode branch

#### Scenario: selectedAnnotationId is editor state, not score state

- **WHEN** the user selects an annotation in annotation mode
- **THEN** `editorState.selectedAnnotationId` is set while `score` is unchanged, so selecting creates no undo entry; deleting it mutates `score.annotations` and IS undoable

#### Scenario: No sticky accidental or articulation state

- **WHEN** the editor state is inspected
- **THEN** there is no `activeAccidental` or `activeArticulations` field; toggling an accidental or articulation always mutates the note under the cursor directly
