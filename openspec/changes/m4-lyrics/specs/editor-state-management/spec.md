## MODIFIED Requirements

### Requirement: Editor state shape

`editorState` SHALL contain at least the following fields:

- `mode: "select" | "input" | "lyrics"` — whether keystrokes select, enter notes, or build syllable text.
- `cursorPosition: { partId: string, measureIndex: number, noteIndex: number } | null` — the active input position, addressed by index into `Measure.notes`. In `lyrics` mode this same field locates the slot under the lyric cursor.
- `selectionAnchor: CursorPosition | null` — the fixed anchor for range selection. Set to the current `cursorPosition` on the first `Shift+arrow` press; cleared to `null` when the selection is collapsed.
- `selection: string[] | null` — all note IDs in the current contiguous range `[anchor .. cursor]`, inclusive. `null` when no range selection is active. This field represents a full in-range set of note IDs, not just a single selected ID.
- `activeDuration: Duration` — the sticky duration mode.
- `activeAccidental: Accidental | null` — sticky accidental applied to the next entered note.
- `activeOctaveShift: number` — sticky octave offset applied to the next entered note.
- `activeArticulations: ArticulationMark[]` — sticky articulations applied to the next entered note.
- `activePart: string | null` — which part row currently has keyboard focus.
- `activeLyricLine: number` — index into the active part's `lyricLines` for lyrics-mode editing. Clamped to the part's verse count when the lyric cursor moves to another part.
- `lyricDraft: string` — the in-progress syllable text being typed in lyrics mode. It lives in `editorState`, NOT in `score`, so per-keystroke edits create no undo history; it is committed into `Syllable.text` only on a commit-and-advance or on exit.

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
