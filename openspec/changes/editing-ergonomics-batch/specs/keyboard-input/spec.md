# Spec Delta

## MODIFIED Requirements

### Requirement: Lyrics mode key bindings

In `lyrics` mode the global keyboard handler SHALL branch on the mode **before** any note-entry handling, so that the lyrics bindings below take precedence and note-entry keys (`-` tie, `.` dot, digits, duration shortcuts) do not fire:

| Key | Binding |
|---|---|
| printable character | append to `editorState.lyricDraft` |
| `Backspace` | delete the last character of `lyricDraft`; with a range selection, clear the range's syllables instead |
| `Delete` | with a range selection, clear the range's syllables |
| `Shift+←` / `Shift+→` | commit draft, extend / shrink a slot-range selection |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | copy / cut / paste the active verse's syllables (lyric clipboard) |
| `Space` | commit draft (`connector: "none"`), advance to next slot |
| `-` | commit draft (`connector: "hyphen"`), advance |
| `_` | commit draft (`connector: "extend"`), advance |
| `←` / `→` | commit draft, move to previous / next slot |
| `↑` / `↓` | commit draft, switch active verse on the same part |
| `Tab` / `Shift+Tab` | commit draft, move to next / previous part's lyrics |
| `Enter` / `Escape` | commit draft, return to `select` mode |

The behavior of each binding (commit semantics, advance over rests, clamp on part switch, lazy verse creation, range selection and range clear) is specified by the lyric-input capability; the lyric clipboard keys by the clipboard-editing capability.

#### Scenario: Printable keys build the draft, not notes

- **WHEN** the editor is in lyrics mode and the user presses `1`
- **THEN** `"1"` is appended to `lyricDraft` and no note is entered

#### Scenario: Mode branch precedes note-entry handling

- **WHEN** the editor is in lyrics mode and the user presses `.`
- **THEN** the keypress is handled by the lyrics bindings (appended to the draft) and does NOT insert a dot note

#### Scenario: Shift+Arrow selects slots in lyrics mode

- **WHEN** the editor is in lyrics mode and the user presses `Shift+→` twice
- **THEN** the draft is committed and a three-slot range selection exists in the active part, without any note being entered

### Requirement: Clipboard shortcuts
In select and input modes, the global keyboard handler SHALL bind:
- `Ctrl+C` — copy the current selection (or the cursor note when no range selection exists) to the clipboard,
- `Ctrl+X` — cut likewise,
- `Ctrl+V` — paste the clipboard at the cursor.

All three SHALL call `preventDefault`. These note-clipboard bindings SHALL NOT fire in lyrics or annotation mode. In lyrics mode the same three keys act on the separate lyric clipboard instead (see clipboard-editing); in annotation mode they stay inert. Copy/cut with no cursor and no selection SHALL be a no-op.

#### Scenario: Copy uses cursor note when no selection
- **WHEN** the user presses `Ctrl+C` with a cursor but no range selection
- **THEN** the clipboard holds a payload of that single note (auto-expanded if it is a tuplet member or dotted head)

#### Scenario: Clipboard keys inert in lyrics mode
- **WHEN** the user presses `Ctrl+V` while in lyrics mode
- **THEN** no notes are pasted; only lyric-clipboard syllables (if any) are written to the active verse

## ADDED Requirements

### Requirement: B opens the measure properties panel

In `select` and `input` mode, pressing `B` with no modifier (no Shift, Ctrl, Alt or Meta) SHALL select the cursor's measure and open the measure properties panel for it — the same result as clicking that measure's barline. It SHALL match the physical key, so Caps Lock does not change it. `annotation` and `lyrics` mode SHALL NOT read it (in lyrics mode `b` is typed text).

#### Scenario: B opens the panel for the cursor's measure

- **WHEN** the editor is in select mode with the cursor in measure 5 and the user presses `B`
- **THEN** measure 5 becomes the selected measure and the properties panel shows its measure properties

#### Scenario: Caps Lock does not change the binding

- **WHEN** Caps Lock is on and the user presses the B key with no modifier
- **THEN** the measure panel opens exactly as without Caps Lock

#### Scenario: Shift+B is not the shortcut

- **WHEN** the user presses `Shift+B` in select mode
- **THEN** the measure panel does not open

#### Scenario: Moving the cursor closes the panel

- **WHEN** the measure panel was opened with `B` and the user presses `→` into the next measure
- **THEN** the measure selection is cleared, as it is after a barline click; pressing `B` again opens the panel for the new measure

#### Scenario: B is typed text in lyrics mode

- **WHEN** the editor is in lyrics mode and the user presses the B key with no modifier
- **THEN** `b` is appended to the lyric draft and no panel opens
