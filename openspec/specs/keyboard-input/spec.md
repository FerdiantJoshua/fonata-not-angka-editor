## ADDED Requirements

### Requirement: Global keyboard handler

A `useKeyboardHandler` hook SHALL attach a single global `keydown` listener that dispatches M2 shortcuts to the appropriate mutation and store action. It SHALL ignore keystrokes when focus is in a text input (e.g. a dialog field), and it SHALL `preventDefault()` for keys it handles so the browser does not scroll or navigate.

#### Scenario: Handler ignores typing in dialog inputs

- **WHEN** a text input (such as the New Score dialog) has focus and the user types
- **THEN** the keyboard handler does not interpret the keystroke as a score shortcut

#### Scenario: Handled keys do not scroll the page

- **WHEN** the user presses a handled key such as Space or an arrow key while the canvas has focus
- **THEN** default browser behavior (page scroll/navigation) is prevented

### Requirement: Input mode vs select mode

The editor SHALL track `editorState.mode` as `"select" | "input"`. In `input` mode, pitch/rest/duration keys enter notes; in `select` mode they do not. `Enter` or `I` SHALL switch from select to input mode; `Escape` SHALL switch from input to select mode. The active mode SHALL be reflected in the cursor's appearance (see score-renderer cursor pass).

#### Scenario: Enter switches to input mode

- **WHEN** the editor is in select mode and the user presses Enter (or `I`)
- **THEN** the mode becomes `input` and subsequent pitch keys enter notes

#### Scenario: Escape returns to select mode

- **WHEN** the editor is in input mode and the user presses Escape
- **THEN** the mode becomes `select`

### Requirement: Pitch and rest entry keys

In input mode, keys `1`–`7` SHALL enter a note of the corresponding scale degree at the cursor (via `insertNoteAtCursor`), and `0` SHALL enter a rest (via `insertRestAtCursor`), both honoring the active duration mode and sticky modifiers. The cursor advances per the entry model (score-mutations).

#### Scenario: Number key enters a note

- **WHEN** the editor is in input mode with quarter active and the user presses `5`
- **THEN** a quarter note of degree 5 is entered at the cursor and the cursor advances

#### Scenario: Zero enters a rest

- **WHEN** the editor is in input mode and the user presses `0`
- **THEN** a rest of the active duration is entered at the cursor

### Requirement: Duration mode shortcuts

`Shift+1` through `Shift+6` SHALL set the sticky active duration to Whole, Half, Quarter, Eighth, Sixteenth, and 32nd respectively (spec §3.4). Whole/Half are UI affordances that expand on insertion (score-mutations). The active duration SHALL persist until changed and be reflected in the toolbar highlight.

#### Scenario: Shift+4 selects eighth

- **WHEN** the user presses `Shift+4`
- **THEN** the active duration becomes eighth and stays eighth for subsequent entries until changed

#### Scenario: Duration is sticky across entries

- **WHEN** the user has eighth active and enters several pitches
- **THEN** every entered note is an eighth until a different duration shortcut is pressed

### Requirement: Modifier keys — octave, accidental, articulation, dot, tie

The handler SHALL support, per spec §3.3, §3.4, §3.6:

- `Shift+↑` / `Shift+↓` — raise / lower the active octave shift (applied to the next entered note).
- `Shift+S` / `Shift+F` — toggle sharp / flat on the selected note; `N` — toggle natural (remove accidental). `/` and `\` are quick aliases for sharp and flat respectively (no-op on rest/dot).
- `Shift+A` / `Shift+D` / `Shift+E` — toggle accent / staccato / fermata on the selected note.
- `.` — insert a one-shot `type: "dot"` note after the cursor note (`insertDotAtCursor`).
- `-` — toggle `Note.tied` on the selected note.

#### Scenario: Shift+S toggles sharp on the selected note

- **WHEN** a note is selected and the user presses `Shift+S`
- **THEN** that note's `accidental` toggles to/from sharp

#### Scenario: Minus toggles tie on the selected note

- **WHEN** a note is selected and the user presses `-`
- **THEN** that note's `tied` property toggles, and pressing `-` again on the same note turns it off

#### Scenario: Period inserts a dot

- **WHEN** the cursor is on a non-rest note and the user presses `.`
- **THEN** a `type: "dot"` note with the active (normalized) duration is inserted after it

### Requirement: Cursor navigation keys

`←` / `→` SHALL move the cursor one note left / right (across measure boundaries). `↑` / `↓` SHALL move to the part row above / below. `Tab` / `Shift+Tab` SHALL move to the first note of the next / previous measure. All moves clamp to valid positions.

#### Scenario: Arrow moves the cursor

- **WHEN** the user presses `→`
- **THEN** the cursor moves to the next note, or to the first note of the next measure if at a measure end

#### Scenario: Tab jumps measures

- **WHEN** the user presses `Tab`
- **THEN** the cursor moves to the first note of the next measure

### Requirement: Measure insert and delete keys

`Ctrl+Enter` SHALL insert a new pre-populated measure after the cursor's measure. `Ctrl+Backspace` SHALL delete the cursor's measure, prompting for confirmation when the measure is non-empty.

#### Scenario: Ctrl+Enter inserts a measure

- **WHEN** the user presses `Ctrl+Enter`
- **THEN** a new pre-populated measure is inserted after the current one and the cursor moves into it

#### Scenario: Ctrl+Backspace deletes a measure

- **WHEN** the user presses `Ctrl+Backspace` on an empty measure
- **THEN** the measure is deleted without a confirmation prompt

### Requirement: Undo and redo keys

`Ctrl+Z` SHALL undo and `Ctrl+Shift+Z` / `Ctrl+Y` SHALL redo, traversing the zundo score history. The `TopBar` undo/redo buttons SHALL invoke the same store actions and reflect `canUndo` / `canRedo`.

#### Scenario: Ctrl+Z reverts the last score change

- **WHEN** the user enters a note and then presses `Ctrl+Z`
- **THEN** the score returns to its state before the note entry

#### Scenario: Redo reapplies an undone change

- **WHEN** the user presses `Ctrl+Z` then `Ctrl+Shift+Z`
- **THEN** the undone change is reapplied

### Requirement: Deferred and inert keys

The handler SHALL reserve but not implement the M7 shortcuts (`Ctrl+C`/`V`/`X`, `Shift+←`/`→`, `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`). `Space` SHALL be consumed (preventing page scroll) but perform no action in v1 (audio is v2). `?` SHALL open the keyboard shortcut reference overlay.

#### Scenario: Space is inert but consumed

- **WHEN** the user presses `Space`
- **THEN** the page does not scroll and no score change occurs

#### Scenario: Question mark opens the shortcut overlay

- **WHEN** the user presses `?`
- **THEN** the keyboard shortcut reference modal opens
