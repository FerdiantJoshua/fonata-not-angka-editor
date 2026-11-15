# divisi Specification

## Purpose
Lets one note carry up to two extra stacked pitches, so a part can split briefly (for example S1 and S2) without adding parts. Covers the voice lines, how the cursor reaches them, and how they are entered and removed.

## Requirements

### Requirement: A note has up to three voice lines

A pitched note SHALL have one to three **voice lines**. Line 1 is the note's own pitch. Lines 2 and 3 are its split pitches, in order from top to bottom. Line 3 SHALL exist only when line 2 exists. Rests and dot notes SHALL have exactly one line.

#### Scenario: Unsplit note

- **WHEN** a note has no split pitches
- **THEN** it has one voice line

#### Scenario: Maximum of three

- **WHEN** a note already has three voice lines and the user tries to add another
- **THEN** nothing is added

#### Scenario: Rests cannot split

- **WHEN** the cursor is on a rest or a dot note
- **THEN** no control or key adds a split pitch to it

### Requirement: Split lines follow the note

Every voice line of a note SHALL share that note's duration, tuplet membership, tie, slurs, articulations and lyric syllable. No edit to a split line SHALL change the bar's rhythm or length. A split pitch SHALL always be a pitch: a degree `1`–`7` with its own octave and accidental.

#### Scenario: Rhythm is untouched

- **WHEN** the user adds, changes or removes a split pitch
- **THEN** every note's duration and position in the bar is unchanged and the bar-length check gives the same result

#### Scenario: Duration change applies to the whole stack

- **WHEN** the user changes the duration of a note that has split pitches
- **THEN** all its lines take the new duration together and the split pitches are kept

#### Scenario: Copy keeps the split

- **WHEN** a note with split pitches is copied and pasted, or its measure is duplicated
- **THEN** the pasted note has the same split pitches

### Requirement: The cursor has a voice line

The cursor SHALL carry a voice line, 1 by default, in addition to its note position. In select and input mode, `Alt+↓` SHALL move it one line down and `Alt+↑` one line up. It SHALL be able to rest on an existing line, or on the first missing line of a pitched note (the next line that could be added), but no further. Moving the cursor to another note SHALL keep the line if that note has it, and otherwise return to line 1. Changing part, changing mode or starting a range selection SHALL return to line 1.

#### Scenario: Step down to an existing line

- **WHEN** the cursor is on line 1 of a note with two lines and the user presses `Alt+↓`
- **THEN** the cursor is on line 2 of the same note

#### Scenario: Step down to add a line

- **WHEN** the cursor is on line 1 of an unsplit pitched note and the user presses `Alt+↓`
- **THEN** the cursor rests on line 2, which is still empty, and the score is unchanged

#### Scenario: Cannot skip a line

- **WHEN** the cursor is on the empty line 2 of an unsplit note and the user presses `Alt+↓`
- **THEN** the cursor stays on line 2

#### Scenario: Top and bottom stops

- **WHEN** the cursor is on line 1 and the user presses `Alt+↑`
- **THEN** nothing happens

#### Scenario: Line is kept across split notes

- **WHEN** the cursor is on line 2 and moves right to a note that also has a line 2
- **THEN** the cursor is on line 2 of that note

#### Scenario: Line resets on an unsplit note

- **WHEN** the cursor is on line 2 and moves right to a note with one line
- **THEN** the cursor is on line 1 of that note

### Requirement: Pitch keys act on the cursor's line

With the cursor on line 2 or 3, in select or input mode:

- `1`–`7` SHALL set that line's pitch in place, creating the line if it is empty. The cursor SHALL NOT move and no note SHALL be inserted.
- The octave keys and the accidental keys SHALL act on that line's pitch only.
- `0` SHALL do nothing.
- Every other key SHALL behave as on line 1.

A new split pitch SHALL start in the same octave as line 1, with no accidental.

#### Scenario: Create a split pitch

- **WHEN** the cursor rests on the empty line 2 of a note `5` and the user types `3`
- **THEN** the note shows `5` on line 1 and `3` on line 2, the cursor stays on line 2, and one undo removes the `3`

#### Scenario: Replace a split pitch

- **WHEN** the cursor is on line 2, which holds `3`, and the user types `4`
- **THEN** line 2 holds `4` and line 1 is unchanged

#### Scenario: Octave on one line

- **WHEN** the cursor is on line 2 and the user lowers the octave
- **THEN** only line 2 gains a dot below

#### Scenario: Input mode does not advance

- **WHEN** the editor is in input mode with the cursor on line 2 and the user types `3`
- **THEN** line 2 is set, no note is inserted and the cursor does not advance

#### Scenario: Line 1 is unchanged

- **WHEN** the cursor is on line 1 of a split note and the user types `6`
- **THEN** line 1 becomes `6` exactly as for an unsplit note, and the split pitches are kept

### Requirement: Removing a split pitch

With the cursor on line 2 or 3, `Delete` or `Backspace` SHALL remove that line's pitch. If a line below it exists, that line SHALL move up, so lines never have a gap. After removal the cursor SHALL stay on the same line number if it still exists, and otherwise move up one line. On line 1, `Delete` keeps its existing behaviour, and the note's split pitches SHALL be removed with it.

#### Scenario: Remove the only split pitch

- **WHEN** the cursor is on line 2 of a two-line note and the user presses `Delete`
- **THEN** the note is unsplit and the cursor is on line 1

#### Scenario: Remove the middle line

- **WHEN** a note has lines `5`, `3`, `1`, the cursor is on line 2 and the user presses `Delete`
- **THEN** the note has lines `5`, `1` and the cursor is on line 2 (`1`)

#### Scenario: Deleting the note clears its split

- **WHEN** the cursor is on line 1 of a split note and the user presses `Delete`
- **THEN** the note becomes a rest with no split pitches

### Requirement: A note that stops being a pitch loses its split

Whenever a note with split pitches becomes a rest or a dot note, or is replaced by one, through any edit, its split pitches SHALL be removed in the same undo step.

#### Scenario: Replace with a rest

- **WHEN** the cursor is on line 1 of a split note in select mode and the user types `0`
- **THEN** the note becomes a rest with no split pitches, and one undo restores the note with its split pitches

#### Scenario: Range delete

- **WHEN** a selected range containing split notes is deleted
- **THEN** every note in the range becomes a rest with no split pitches

### Requirement: Toolbar voice-line control

The toolbar SHALL show a voice-line control between the Natural control and the Accent control. It SHALL show the cursor's current line and let the user pick line 1, 2 or 3. A line SHALL be offered only if the cursor could rest on it. The control SHALL be disabled when there is no cursor, or the cursor's note is a rest or a dot note. While the cursor is on line 2 or 3, the toolbar's octave and accidental controls SHALL show and change that line's pitch.

#### Scenario: Position

- **WHEN** the toolbar is shown
- **THEN** the voice-line control sits after Natural and before Accent

#### Scenario: Pick line 2 with the mouse

- **WHEN** the cursor is on an unsplit pitched note and the user picks line 2 in the control
- **THEN** the cursor rests on the empty line 2, and typing `3` creates the split pitch

#### Scenario: Line 3 not offered yet

- **WHEN** the cursor's note has one line
- **THEN** the control does not offer line 3

#### Scenario: Disabled on a rest

- **WHEN** the cursor is on a rest
- **THEN** the control is disabled

#### Scenario: Inspector follows the line

- **WHEN** the cursor is on line 2, whose pitch is flat, while line 1 is natural
- **THEN** the toolbar's flat control shows as active

### Requirement: Note Properties lists the voice lines

For a pitched note, the Note Properties panel SHALL list its voice lines, mark the cursor's line, let the user select a line, and let the user remove line 2 or line 3. It SHALL offer adding the next line while the note has fewer than three.

#### Scenario: Lines are listed

- **WHEN** the cursor is on a note with lines `5` and `3`
- **THEN** the panel lists line 1 (`5`) and line 2 (`3`), with the cursor's line marked

#### Scenario: Remove from the panel

- **WHEN** the user removes line 2 in the panel
- **THEN** the note is unsplit, in one undo step

### Requirement: Clicking a stacked numeral selects its line

A click on a note SHALL put the cursor on that note and on the voice line nearest to the click. A click on an unsplit note SHALL give line 1. Double-click, `Shift`+click and the context menu SHALL keep their existing meaning and act on the note.

#### Scenario: Click the lower numeral

- **WHEN** the user clicks the lower numeral of a two-line note
- **THEN** the cursor is on that note, line 2

#### Scenario: Click an unsplit note

- **WHEN** the cursor is on line 2 somewhere and the user clicks an unsplit note
- **THEN** the cursor is on that note, line 1

### Requirement: Shortcuts reference lists the voice-line keys

The shortcuts reference SHALL list `Alt+↓` / `Alt+↑` as moving the cursor between a note's voice lines, and SHALL say that on a split line `1`–`7` set the pitch and `Delete` removes it.

#### Scenario: Keys are documented

- **WHEN** the user opens the shortcuts reference
- **THEN** the note-writing section lists the voice-line keys with those descriptions
