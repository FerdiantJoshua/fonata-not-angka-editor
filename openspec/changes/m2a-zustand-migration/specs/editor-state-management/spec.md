## ADDED Requirements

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

- `mode: "select" | "input"` — whether keystrokes select or enter notes.
- `cursorPosition: { partId: string, measureIndex: number, noteIndex: number } | null` — the active input position, addressed by index into `Measure.notes`.
- `selection: string[] | null` — selected note ids, reserved for future range selection.
- `activeDuration: Duration` — the sticky duration mode.
- `activeAccidental: Accidental | null` — sticky accidental applied to the next entered note.
- `activeOctaveShift: number` — sticky octave offset applied to the next entered note.
- `activeArticulations: ArticulationMark[]` — sticky articulations applied to the next entered note.
- `activePart: string | null` — which part row currently has keyboard focus.

#### Scenario: Cursor position addresses a note by index

- **WHEN** `cursorPosition` is non-null
- **THEN** it identifies a note via `{ partId, measureIndex, noteIndex }`, where `noteIndex` is an index into that measure's `notes` array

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
