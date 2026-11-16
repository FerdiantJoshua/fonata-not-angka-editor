# Spec Delta

## MODIFIED Requirements

### Requirement: Editor state shape

`editorState` SHALL contain at least the following fields:

- `mode: "select" | "input" | "lyrics" | "annotation" | "chord"` — whether keystrokes select, enter notes, build syllable text, place/edit annotations, or build chord text.
- `cursorPosition: { partId: string, measureIndex: number, noteIndex: number } | null` — the active input position, addressed by index into `Measure.notes`. In `lyrics` mode this same field locates the slot under the lyric cursor; in `annotation` mode it locates the slot under the annotation cursor. In `chord` mode it locates the active part's note sounding at the chord cursor's tick.
- `selectionAnchor: CursorPosition | null` — the fixed anchor for range selection. Set to the current `cursorPosition` on the first `Shift+arrow` press; cleared to `null` when the selection is collapsed.
- `selection: string[] | null` — all note IDs in the current contiguous range `[anchor .. cursor]`, inclusive. `null` when no range selection is active. This field represents a full in-range set of note IDs, not just a single selected ID.
- `activeDuration: Duration` — the sticky duration mode.
- `activeOctaveShift: number` — sticky octave offset applied to the next entered note.
- `activePart: string | null` — which part row currently has keyboard focus. Kept in sync with `cursorPosition.partId` by every cursor-moving action (arrow/Tab navigation, note clicks, mode-entry placement) in addition to explicit voice-panel selection; it drives the active-voice highlight bar on the canvas.
- `activeLyricLine: number` — index into the active part's `lyricLines` for lyrics-mode editing. Clamped to the part's verse count when the lyric cursor moves to another part.
- `lyricDraft: string` — the in-progress syllable text being typed in lyrics mode. It lives in `editorState`, NOT in `score`, so per-keystroke edits create no undo history; it is committed into `Syllable.text` only on a commit-and-advance or on exit.
- `selectedAnnotationId: string | null` — the id of the annotation currently selected for editing or deletion in `annotation` mode. It lives in `editorState`, NOT in `score`, so selecting an annotation creates no undo entry; only the underlying create/update/delete of `score.annotations` is undoable.
- `chordTickOffset: number | null` — the chord cursor's tick within `cursorPosition.measureIndex`, in the fixed chord tick unit (see the score-data-model capability). Non-null only in `chord` mode; cleared on leaving it. Together with the measure index it names the chord slot under the cursor, which may be a tick where the active part starts no note.
- `chordDraft: string` — the in-progress chord text in `chord` mode. Like `lyricDraft`, it lives in `editorState`, NOT in `score`, and is written to `Score.chords` only on a save (`Space`, an arrow move, or leaving the mode).
- `chordSelectionAnchor: { measureIndex: number, tickOffset: number } | null` — the fixed end of a chord-slot range in `chord` mode. `null` when no chord range is active.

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

#### Scenario: chord mode keeps one cursor

- **WHEN** the user enters `chord` mode with the cursor on a soprano note starting on beat 2 of measure 3
- **THEN** `mode` is `"chord"`, `chordTickOffset` is one quarter note in the fixed chord tick unit, and `cursorPosition` still points at that soprano note

#### Scenario: chordTickOffset is cleared on leaving

- **WHEN** the user leaves `chord` mode
- **THEN** `chordTickOffset` is `null`, `chordSelectionAnchor` is `null`, and `cursorPosition` is unchanged

#### Scenario: chordDraft is editor state, not score state

- **WHEN** the user types characters in `chord` mode
- **THEN** `editorState.chordDraft` updates per keystroke while `score` is unchanged

### Requirement: Toolbar mode buttons

The toolbar SHALL show five mode buttons — Select, Input, Annotation, Lyrics, Chord — with the current mode shown as pressed. They replace the read-only mode indicator. A button SHALL produce the same state as that mode's keyboard entry, through the same shared logic. That includes cursor placement, verse creation, the annotation band, the chord cursor tick, and the panel. Clicking a button SHALL NOT move keyboard focus off the score, so arrow keys keep driving the score cursor.

#### Scenario: Button and keyboard agree

- **WHEN** the same editor state is switched to annotation mode once with the toolbar button and once with `Ctrl+Alt+K`
- **THEN** both produce identical editor state, UI state and score

#### Scenario: Leaving lyrics mode by button keeps the draft

- **WHEN** the user has typed `"glo"` in lyrics mode and clicks the Select button
- **THEN** `"glo"` is committed to the active verse before the mode changes, exactly as `Escape` would commit it

#### Scenario: Entering lyrics mode by button creates verse 1

- **WHEN** the active part has no verses and the user clicks the Lyrics button
- **THEN** verse 1 is created and the lyric cursor sits at the note cursor's position

#### Scenario: Arrow keys still move the score cursor after a click

- **WHEN** the user clicks the Input button and then presses `→`
- **THEN** the score cursor moves one slot and the mode buttons do not change

#### Scenario: Chord button and keyboard agree

- **WHEN** the same editor state is switched to chord mode once with the Chord button and once with `Ctrl+Alt+C`
- **THEN** both produce identical editor state, UI state and score

#### Scenario: Leaving chord mode by button keeps the draft

- **WHEN** the user has typed `"Em"` in chord mode and clicks the Select button
- **THEN** `"Em"` is saved at the chord cursor's slot before the mode changes, exactly as `Escape` would save it

#### Scenario: Chord button refused while chords are hidden

- **WHEN** Show chords is off and the user clicks the Chord button
- **THEN** the mode does not change and the same message as for `Ctrl+Alt+C` is shown
