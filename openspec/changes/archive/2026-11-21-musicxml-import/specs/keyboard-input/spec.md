# Spec Delta: keyboard-input

## MODIFIED Requirements

### Requirement: Modifier keys — octave, accidental, articulation, dot, tie

The handler SHALL support, per spec §3.3, §3.4, §3.6:

- `Ctrl+↑` / `Ctrl+↓` — in input mode: raise / lower the active octave shift (applied to the next entered note); in both modes they also shift the cursor note's octave per the existing per-note toggle. When a range selection of two or more notes exists, they SHALL instead shift every note in the range by one octave (the range octave shift in score-mutations), on every voice line, and show the rejection message as a toast when the shift is blocked. `Shift+↑` / `Shift+↓` were reassigned in M3 for range selection collapse + part navigation.
- `Shift+S` / `Shift+F` — toggle sharp / flat on the selected note; `N` — toggle natural (remove accidental). `/` and `\` are quick aliases for sharp and flat respectively (no-op on rest/dot). These operate on the note under the cursor in every note-entry mode; there is no pre-armed sticky accidental.
- `Shift+A` / `Shift+D` / `Shift+E` — toggle accent / staccato / fermata on the selected note. There is no pre-armed sticky articulation.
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

#### Scenario: Ctrl+Up raises a range by an octave

- **WHEN** a range of eight Bass notes is selected and the user presses `Ctrl+↑`
- **THEN** every note in the range gains one octave, its split pitches included, and the range stays selected

#### Scenario: Blocked range shift shows why

- **WHEN** a selected range holds an undotted note with 4 dots above and the user presses `Ctrl+↑`
- **THEN** no note changes and a toast says the range would pass the 4-dot limit

## ADDED Requirements

### Requirement: Toolbar octave buttons act on a range selection

The toolbar's octave raise and lower buttons SHALL behave like `Ctrl+↑` and `Ctrl+↓`. With a range selection of two or more notes, they SHALL apply the range octave shift. Otherwise they SHALL act on the cursor note or its current voice line as before.

#### Scenario: Toolbar lowers a range

- **WHEN** a range of Tenor notes is selected and the user clicks the toolbar's lower-octave button
- **THEN** every note in the range loses one octave
