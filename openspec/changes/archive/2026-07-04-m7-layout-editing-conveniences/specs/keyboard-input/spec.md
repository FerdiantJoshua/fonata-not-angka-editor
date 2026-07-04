# keyboard-input (delta)

## ADDED Requirements

### Requirement: Clipboard shortcuts
In select and input modes, the global keyboard handler SHALL bind:
- `Ctrl+C` — copy the current selection (or the cursor note when no range selection exists) to the clipboard,
- `Ctrl+X` — cut likewise,
- `Ctrl+V` — paste the clipboard at the cursor.

All three SHALL call `preventDefault`. They SHALL NOT fire in lyrics or annotation mode (where typing and native clipboard behavior must remain untouched). Copy/cut with no cursor and no selection SHALL be a no-op.

#### Scenario: Copy uses cursor note when no selection
- **WHEN** the user presses `Ctrl+C` with a cursor but no range selection
- **THEN** the clipboard holds a payload of that single note (auto-expanded if it is a tuplet member or dotted head)

#### Scenario: Clipboard keys inert in lyrics mode
- **WHEN** the user presses `Ctrl+V` while in lyrics mode
- **THEN** no score paste occurs

### Requirement: Select-all shortcut
`Ctrl+A` in select or input mode SHALL select all notes of the cursor's part (per the clipboard-editing capability) and SHALL call `preventDefault` to suppress the browser's select-all. It SHALL NOT fire in lyrics or annotation mode.

#### Scenario: Select-all binds in select mode
- **WHEN** the user presses `Ctrl+A` in select mode
- **THEN** the whole part's note sequence is selected and the page text is not browser-selected

### Requirement: Duplicate-measure shortcut
`Ctrl+D` in select or input mode SHALL duplicate the cursor's measure column (per the clipboard-editing capability) and SHALL call `preventDefault` to suppress the browser's bookmark dialog.

#### Scenario: Duplicate binds
- **WHEN** the user presses `Ctrl+D` with the cursor in measure 3
- **THEN** a duplicated measure column appears as measure 4 and no browser bookmark dialog opens

### Requirement: Line-break shortcut
`Ctrl+Shift+Enter` in select or input mode SHALL toggle a forced line break before the cursor's measure (per the layout-control capability). Plain `Ctrl+Enter` (insert measure) is unchanged.

#### Scenario: Shortcut toggles the break
- **WHEN** the user presses `Ctrl+Shift+Enter`
- **THEN** `toggleLineBreak` runs for the cursor measure and `insertMeasure` does not

### Requirement: Collapse/expand shortcut
`Ctrl+Shift+M` in select or input mode SHALL collapse the selection's rest-only measure columns, or expand when the cursor is on a collapsed block (per the multi-rest-collapse capability).

#### Scenario: Shortcut routes to collapse or expand
- **WHEN** the user presses `Ctrl+Shift+M` with the cursor on a collapsed block
- **THEN** the block expands; with a rest-only column selection instead, the range collapses
