# editor-state-management Specification

## Purpose
Specifies the Zustand store structure, editor state shape, and undo/redo tracking for the not angka editor. Added in M2a; extended with selectionAnchor and range selection in M3.

## Requirements

### Requirement: Centralized editor store

The editor SHALL hold all of its mutable state in a single Zustand store (`src/store/useEditorStore.ts`). The store SHALL expose three top-level slices:

- `score: Score` — the canonical score, source of truth for all rendered content.
- `editorState` — cursor position, input mode, selection, and the sticky input modifiers (active duration, accidental, octave shift, articulations, active part).
- `uiState` — panel visibility, active right-panel mode, dialog/modal open flags, and zoom.

Components SHALL read editor state from the store via hooks and SHALL NOT hold a duplicate copy of `score`, cursor, or panel state in local `useState`.

#### Scenario: Store is the single source of truth for score

- **WHEN** any component needs to read or display the current score
- **THEN** it reads `score` from the store rather than from a prop chain rooted in local `useState`

#### Scenario: Editor state slices are separated

- **WHEN** the store is initialized
- **THEN** it exposes `score`, `editorState`, and `uiState` as distinct slices, each independently updatable

### Requirement: Typed setter actions

All writes to the store SHALL go through typed action methods — `setScore(score)`, `setEditorState(patch)`, and `setUiState(patch)` — where the `editorState` and `uiState` setters accept a partial patch that is shallow-merged into the existing slice. Components SHALL NOT mutate store state directly.

#### Scenario: Partial patch merges into editorState

- **WHEN** a caller invokes `setEditorState({ cursorPosition })`
- **THEN** only `cursorPosition` is replaced and all other `editorState` fields retain their previous values

#### Scenario: Score replacement is atomic

- **WHEN** a caller invokes `setScore(nextScore)`
- **THEN** the store's `score` slice is replaced wholesale with `nextScore`

### Requirement: Undo/redo history tracks score only

The store SHALL be wrapped with zundo so that score history can be traversed with undo/redo. The history SHALL snapshot the `score` slice only — changes to `editorState` or `uiState` SHALL NOT create undo entries. The undo history limit SHALL be 100 steps (per spec §4.6). The keyboard bindings and UI controls that trigger undo/redo are introduced in the keyboard-input change; this change only establishes the history-tracking store.

#### Scenario: Editor state changes do not pollute undo history

- **WHEN** `setEditorState` or `setUiState` is called
- **THEN** no new undo entry is created and the existing score-history stack is unchanged

#### Scenario: Score changes create undo entries

- **WHEN** `setScore` is called with a new score
- **THEN** the previous score is pushed onto the undo history, bounded to the most recent 100 entries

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

### Requirement: UI state shape

`uiState` SHALL contain at least the following fields:

- `leftPanelCollapsed: boolean` and `rightPanelCollapsed: boolean` — panel visibility.
- `panelMode: "score" | "note" | "slur" | "annotation"` — which context the right panel shows.
- `shortcutsModalOpen: boolean` and `newScoreDialogOpen: boolean` — dialog visibility.
- `zoom: number` — canvas zoom factor.

#### Scenario: Panel collapse persists across renders

- **WHEN** the user collapses a side panel and `setUiState({ leftPanelCollapsed: true })` is called
- **THEN** the panel stays collapsed across subsequent re-renders because the flag lives in the store, not in component-local state

### Requirement: Panels consume the canonical model

The panel components (`toolbar`, `voice-panel`, `properties-panel`) SHALL operate on the canonical model types (`Score`, `Part`, `Duration`) imported from `@/src/model`. The legacy adapter types `LegacyVoice` and `LegacyScoreSettings` SHALL be removed.

#### Scenario: Voice panel receives canonical parts

- **WHEN** the voice panel renders the list of voices
- **THEN** it receives `Part[]` from `score.parts`, not a `LegacyVoice[]` adapter array

#### Scenario: Toolbar uses the model Duration type

- **WHEN** the toolbar references a note duration
- **THEN** it uses the `Duration` type imported from `@/src/model`, with no locally redefined duration union

### Requirement: Toolbar reflects the sequential duration scheme

The toolbar duration strip SHALL label its shortcuts using the sequential `Shift+1`–`Shift+6` scheme (whole → 32nd) defined in spec §3.4, replacing the old denominator-based labels. The dot and tie controls SHALL be presented as one-shot actions rather than sticky toggle modes; `editorState` SHALL NOT carry `isDotted` or `isTied` mode flags.

#### Scenario: Duration buttons show sequential shortcut labels

- **WHEN** the toolbar renders the duration strip
- **THEN** each button's shortcut hint reads `Shift+1` through `Shift+6` in increasing subdivision order, not `Shift+4`/`Shift+8`-style denominator labels

#### Scenario: No sticky dot/tie mode in editor state

- **WHEN** the editor state is inspected
- **THEN** there is no `isDotted` or `isTied` boolean mode field; dot and tie are realized as one-shot actions on the cursor note (wired in the keyboard-input change)

### Requirement: Clipboard lives outside the store
The internal clipboard SHALL be held in a module-level singleton (`src/model/clipboard.ts`), not in the Zustand store: no rendering depends on clipboard contents, clipboard operations must create no undo entries, and the clipboard must not be persisted to localStorage. Copy/cut/paste mutations of `score` remain undoable through the normal `setScore` path.

#### Scenario: Copy creates no undo entry
- **WHEN** the user copies a selection and then presses `Ctrl+Z`
- **THEN** the undo affects the last score mutation, not the copy — and the clipboard still holds the payload

#### Scenario: Clipboard not persisted
- **WHEN** the page reloads
- **THEN** the internal clipboard is empty (the best-effort system-clipboard mirror may still allow cross-reload paste per the clipboard-editing capability)

### Requirement: Cursor position on a collapsed block
`cursorPosition` on a collapsed block SHALL be represented as the group's first measure index, note index 0. Navigation helpers SHALL skip the remaining hidden measures so the block behaves as a single stop, and the cursor overlay SHALL render across the block's full width so the user sees the block as the selected unit.

#### Scenario: Cursor overlay spans the block
- **WHEN** the cursor lands on a collapsed block
- **THEN** the cursor rectangle covers the block's x-extent in the active part's band

### Requirement: Selected slur state
`EditorState` SHALL gain `selectedSlurId: string | null` — the slur selected by clicking its arc. The field is transient UI state:
- It SHALL live outside the undo history (zundo continues to partialize on `score` only).
- It SHALL be set only by slur-arc click resolution.
- It SHALL be cleared by `Escape`, by any cursor move, selection change, or mode change, and after the selected slur is deleted.

#### Scenario: Selection survives unrelated UI changes only
- **WHEN** a slur is selected and the user moves the cursor with an arrow key
- **THEN** `selectedSlurId` is cleared

#### Scenario: No undo entries from slur selection
- **WHEN** the user clicks a slur arc and then presses `Ctrl+Z`
- **THEN** the undo affects the last score change, not the slur selection

### Requirement: View mode is a per-user preference outside the score

The page/pageless view mode SHALL be stored as a per-user setting alongside `zoom` in the user view state persisted to localStorage. It SHALL NOT be part of `Score` and SHALL NOT be written into the `.notangka` file.

The default SHALL be page view. The setting SHALL survive a page reload.

#### Scenario: View mode persists across reloads

- **WHEN** the user switches to pageless view and reloads the application
- **THEN** the editor opens in pageless view

#### Scenario: View mode is absent from the score file

- **WHEN** a score is saved and the file is inspected
- **THEN** it contains no view-mode field

#### Scenario: View mode does not travel with a shared score

- **WHEN** a user opens a score saved by someone who was using a different view mode
- **THEN** the score opens in the opening user's own last-used mode

#### Scenario: Default is page view

- **WHEN** a user opens the editor for the first time
- **THEN** the view mode is page view

#### Scenario: Switching view mode is not undoable

- **WHEN** the user switches view mode and then triggers undo
- **THEN** the view mode is unchanged and the undo applies to the last score edit, because view mode is not part of `score`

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
