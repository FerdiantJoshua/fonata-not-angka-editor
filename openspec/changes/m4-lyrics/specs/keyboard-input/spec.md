## MODIFIED Requirements

### Requirement: Input mode vs select mode

The editor SHALL track `editorState.mode` as `"select" | "input" | "lyrics"`. In `input` mode, pitch/rest/duration keys enter notes; in `select` mode they do not; in `lyrics` mode, printable keystrokes build syllable text (see the lyrics-mode key bindings requirement). `Enter` or `I` SHALL switch from select to input mode; `Ctrl+Shift+L` SHALL switch into lyrics mode (see lyric-input); `Escape` SHALL switch from input or lyrics mode back to select mode. The active mode SHALL be reflected in the cursor's appearance (see score-renderer cursor pass; in lyrics mode the lyric pass renders the editing caret).

#### Scenario: Enter switches to input mode

- **WHEN** the editor is in select mode and the user presses Enter (or `I`)
- **THEN** the mode becomes `input` and subsequent pitch keys enter notes

#### Scenario: Escape returns to select mode

- **WHEN** the editor is in input or lyrics mode and the user presses Escape
- **THEN** the mode becomes `select`

#### Scenario: Ctrl+Shift+L switches to lyrics mode

- **WHEN** the editor is in select or input mode and the user presses `Ctrl+Shift+L`
- **THEN** the mode becomes `lyrics` and printable keys build syllable text

## ADDED Requirements

### Requirement: Lyrics mode key bindings

In `lyrics` mode the global keyboard handler SHALL branch on the mode **before** any note-entry handling, so that the lyrics bindings below take precedence and note-entry keys (`-` tie, `.` dot, digits, duration shortcuts) do not fire:

| Key | Binding |
|---|---|
| printable character | append to `editorState.lyricDraft` |
| `Backspace` | delete the last character of `lyricDraft` |
| `Space` | commit draft (`connector: "none"`), advance to next slot |
| `-` | commit draft (`connector: "hyphen"`), advance |
| `_` | commit draft (`connector: "extend"`), advance |
| `←` / `→` | commit draft, move to previous / next slot |
| `↑` / `↓` | commit draft, switch active verse on the same part |
| `Tab` / `Shift+Tab` | commit draft, move to next / previous part's lyrics |
| `Enter` / `Escape` | commit draft, return to `select` mode |

The behavior of each binding (commit semantics, advance over rests, clamp on part switch, lazy verse creation) is specified by the lyric-input capability.

#### Scenario: Printable keys build the draft, not notes

- **WHEN** the editor is in lyrics mode and the user presses `1`
- **THEN** `"1"` is appended to `lyricDraft` and no note is entered

#### Scenario: Mode branch precedes note-entry handling

- **WHEN** the editor is in lyrics mode and the user presses `.`
- **THEN** the keypress is handled by the lyrics bindings (appended to the draft) and does NOT insert a dot note
