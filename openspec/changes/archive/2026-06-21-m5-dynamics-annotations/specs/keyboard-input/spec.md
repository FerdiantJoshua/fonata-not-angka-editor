## ADDED Requirements

### Requirement: Enter annotation mode shortcut

The global keyboard handler SHALL bind `Ctrl+Alt+K` to enter `annotation` mode from `select` or
`input` mode. Entry SHALL place the annotation cursor at the slot under the current note cursor in
the active part's band. This establishes a `Ctrl+Alt+<letter>` convention for mode entry (the
lyrics-mode entry is planned to migrate to `Ctrl+Alt+L` in a later milestone, out of scope here).

#### Scenario: Ctrl+Alt+K enters annotation mode

- **WHEN** the editor is in `select` mode and the user presses `Ctrl+Alt+K`
- **THEN** `editorState.mode` becomes `"annotation"` and the annotation cursor is at the current note's slot

### Requirement: Annotation-mode keymap

When `editorState.mode === "annotation"`, the handler SHALL branch on the annotation mode BEFORE
the note-entry and lyrics branches, so annotation keys do not collide with note-entry keys. The
keymap SHALL be:

- `←` / `→` — move the annotation cursor to the previous / next slot in the current band.
- `↑` / `↓` — move the cursor between bands (system band ↔ each part's band).
- `Delete` / `Backspace` — remove the selected annotation.
- `Enter` / `Escape` — commit any in-progress edit and exit to `select` mode.

Placement of a `dynamic` is performed via the toolbar palette and editing of `text` /
`modulationCue` / `tempoChange` values via the right panel (see the annotation-input capability);
those are not raw key bindings.

#### Scenario: Arrow keys navigate annotation slots, not notes

- **WHEN** the editor is in `annotation` mode and the user presses `→`
- **THEN** the annotation cursor advances to the next slot and the note cursor is unaffected

#### Scenario: Delete removes the selected annotation

- **WHEN** the editor is in `annotation` mode with an annotation selected and the user presses `Delete`
- **THEN** that annotation is removed from `score.annotations`

#### Scenario: Escape exits to select mode

- **WHEN** the editor is in `annotation` mode and the user presses `Escape`
- **THEN** `editorState.mode` becomes `"select"`

### Requirement: Key change shortcut

The handler SHALL bind `Ctrl+K` to open the key-change dialog at the measure under the cursor,
writing the result to `Measure.keyChange`. The binding SHALL call `preventDefault()` to override
the browser's default `Ctrl+K` behavior. The binding is provisional and may be rebound after
testing.

#### Scenario: Ctrl+K opens the key-change dialog

- **WHEN** the cursor is at a measure and the user presses `Ctrl+K`
- **THEN** the key-change dialog opens and the browser's default `Ctrl+K` action does not fire

#### Scenario: Confirming the dialog writes the measure field

- **WHEN** the user confirms a key of `Db` in the dialog at measure index 9
- **THEN** `Measure.keyChange` at index 9 becomes `"Db"` and no annotation is created
