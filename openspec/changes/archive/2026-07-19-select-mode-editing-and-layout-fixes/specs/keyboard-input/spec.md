# keyboard-input — Delta Spec

## MODIFIED Requirements

### Requirement: Pitch and rest entry keys

In input mode, keys `1`–`7` SHALL enter a note of the corresponding scale degree at the cursor (via `insertNoteAtCursor`), and `0` SHALL enter a rest (via `insertRestAtCursor`), both honoring the active duration mode and the active octave shift. The cursor advances per the entry model (score-mutations). Accidentals and articulations are never pre-armed for the next entry — notes are entered plain and modified afterwards (see the select-mode-editing capability and the removal of `activeAccidental` / `activeArticulations` in editor-state-management).

In select mode, keys `1`–`7` and `0` SHALL instead replace the note under the cursor in place per the select-mode-editing capability (slot duration/tuplet/voice preserved, cursor does not move).

#### Scenario: Number key enters a note

- **WHEN** the editor is in input mode with quarter active and the user presses `5`
- **THEN** a quarter note of degree 5 is entered at the cursor and the cursor advances

#### Scenario: Zero enters a rest

- **WHEN** the editor is in input mode and the user presses `0`
- **THEN** a rest of the active duration is entered at the cursor

#### Scenario: Entered notes are plain

- **WHEN** the user enters a note in input mode
- **THEN** it is created with `accidental: null` and `articulations: []`; accidentals and articulations are applied afterwards via the per-note toggles

#### Scenario: Number key replaces in select mode

- **WHEN** the editor is in select mode with the cursor on an eighth note and the user presses `5`
- **THEN** the slot's pitch becomes degree 5 with the eighth duration preserved and the cursor stays on the same slot

### Requirement: Duration mode shortcuts

`Shift+1` through `Shift+6` SHALL map to Whole, Half, Quarter, Eighth, Sixteenth, and 32nd respectively (spec §3.4), with mode-dependent effect:

- In input mode: set the sticky active duration (Whole/Half are UI affordances that expand on insertion — score-mutations). The active duration SHALL persist until changed and be reflected in the toolbar highlight. No existing note changes.
- In select mode: re-place the note under the cursor at the pressed duration per the select-mode-editing capability (identity preserved, insert-identical tick resolution, cursor stays put). The sticky `activeDuration` is also updated so a subsequent switch to input mode starts from the last chosen duration.

#### Scenario: Shift+4 selects eighth in input mode

- **WHEN** the editor is in input mode and the user presses `Shift+4`
- **THEN** the active duration becomes eighth and stays eighth for subsequent entries until changed

#### Scenario: Duration is sticky across entries

- **WHEN** the user has eighth active and enters several pitches in input mode
- **THEN** every entered note is an eighth until a different duration shortcut is pressed

#### Scenario: Shift+4 re-places the cursor note in select mode

- **WHEN** the editor is in select mode with the cursor on a quarter note and the user presses `Shift+4`
- **THEN** that note becomes an eighth (same pitch), the freed remainder is rest-filled, and the cursor does not move

### Requirement: Modifier keys — octave, accidental, articulation, dot, tie

The handler SHALL support, per spec §3.3, §3.4, §3.6:

- `Ctrl+↑` / `Ctrl+↓` — in input mode: raise / lower the active octave shift (applied to the next entered note); in both modes they also shift the cursor note's octave per the existing per-note toggle. `Shift+↑` / `Shift+↓` were reassigned in M3 for range selection collapse + part navigation.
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
