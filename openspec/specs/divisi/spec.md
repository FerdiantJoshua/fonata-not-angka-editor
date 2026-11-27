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

### Requirement: Extract divisi command

Each part's voice panel ⋯ menu SHALL offer "Extract divisi…". It SHALL open a dialog with:

- a target picker: **New part** first, then every other part
- a scope choice
- a live preview

Confirming SHALL move the **last voice line** of each split note in the source part to the target, as the target note's own pitch (line 1). Cancelling SHALL change nothing.

#### Scenario: Open from the menu

- **WHEN** the user opens Soprano's ⋯ menu and picks "Extract divisi…"
- **THEN** a dialog opens with Soprano as the source and a target picker that lists New part, then every part except Soprano

#### Scenario: Cancel

- **WHEN** the user closes the dialog without confirming
- **THEN** the score is unchanged, no part is created, and nothing is added to undo history

### Requirement: Default target

The target picker SHALL start on the part directly below the source when that part is all rests under at least half of the source's split notes. Otherwise it SHALL start on New part.

#### Scenario: Empty part below

- **WHEN** the dialog opens for Soprano and Alto is all rests under most of Soprano's split notes
- **THEN** the target picker starts on Alto

#### Scenario: Busy part below

- **WHEN** the dialog opens for Soprano and Alto has its own notes under most of Soprano's split notes
- **THEN** the target picker starts on New part

#### Scenario: Last part

- **WHEN** the dialog opens for the last part in part order
- **THEN** the target picker starts on New part

### Requirement: Extract into a new part

With New part as the target, confirming SHALL create a part right after the source in part order, then extract into it. The extraction and the new part SHALL be one undo step. The new part SHALL have:

- the source's name with ` (lower)` appended (`S` → `S (lower)`). If that name is taken, ` (lower 2)`, ` (lower 3)`, and so on. The source name is never parsed or changed.
- the source's color, visibility and hide settings
- full rests in every bar
- no lyrics

#### Scenario: New part after the source

- **WHEN** parts are S, A, T, B and the user extracts Tenor into New part
- **THEN** parts are S, A, T, T (lower), B and T (lower) holds Tenor's last voice lines

#### Scenario: Name ending in a number

- **WHEN** the user extracts `Soprano voice 1` into New part
- **THEN** the new part is named `Soprano voice 1 (lower)`

#### Scenario: Name taken

- **WHEN** a part named `S (lower)` already exists and the user extracts Soprano into New part
- **THEN** the new part is named `S (lower 2)`

#### Scenario: Every unit fits

- **WHEN** the target is New part
- **THEN** the preview shows no skipped units, since the new part is all rests

#### Scenario: Undo removes the part

- **WHEN** the user extracts into New part and presses undo once
- **THEN** the new part is gone and the source has its split pitches back

### Requirement: Only the last voice line moves

For each split note, extraction SHALL take only its last line: line 2 of a two-line note, or line 3 of a three-line note. The lines before it SHALL stay on the source note, unchanged. A note that has one line SHALL be left alone.

#### Scenario: Two-line note

- **WHEN** a Soprano note has lines `6`, `4` and it is extracted to an empty Alto
- **THEN** Soprano has the unsplit note `6` and Alto has `4` at the same position

#### Scenario: Three-line note

- **WHEN** a Soprano note has lines `1`, `6`, `4` and it is extracted
- **THEN** Soprano keeps lines `1`, `6` and Alto gets `4`

### Requirement: A unit is a note and its sustain dots

The unit extraction moves SHALL be the split note together with the sustain dots that follow it, including dots in later bars. The target SHALL get that same rhythm, with the moved pitch on the note and the same dots after it. Tuplet membership SHALL be kept.

#### Scenario: Sustain dot is copied

- **WHEN** Soprano has `6`/`4` as a quarter followed by an eighth sustain dot, and Alto is all rests there
- **THEN** Alto gets `4` as a quarter followed by an eighth sustain dot at the same ticks

#### Scenario: Unit crosses a barline

- **WHEN** a split note at the end of bar 97 is sustained by dots at the start of bar 98, and Alto is all rests over both parts
- **THEN** Alto gets the note in bar 97 and the dots in bar 98

#### Scenario: Tuplet is kept

- **WHEN** a split note is a triplet member and the target is all rests over the whole triplet
- **THEN** the target note is a triplet member with the same ratio and position

### Requirement: The target must be free over the whole unit

A unit SHALL move only when the target part holds nothing but rests over every tick the unit covers, in every bar it touches. A rest's sustain dot counts as rest. Otherwise the unit SHALL be skipped, and its split pitch SHALL stay on the source. A unit SHALL never move in part.

Where the target's rests are divided differently from the unit, the target's rests SHALL be re-divided so the unit fits. Leftover rest time before and after the unit SHALL stay as rests.

#### Scenario: Target has notes

- **WHEN** Bass already has a note under a split Tenor note
- **THEN** that unit is skipped, Tenor keeps its split pitch, and Bass is unchanged

#### Scenario: Fits inside a longer rest

- **WHEN** Alto has notes on beats 1–3 and a quarter rest on beat 4, and Soprano splits on beat 4 as two eighths
- **THEN** both eighths move into Alto's beat 4 and Alto's beats 1–3 are unchanged

#### Scenario: Different rest division

- **WHEN** Alto is four quarter rests and the Soprano unit is a quarter plus an eighth sustain dot
- **THEN** Alto gets the note and dot, then an eighth rest, and the bar still has the right length

#### Scenario: Partly blocked across a barline

- **WHEN** a unit's first bar is free in the target but its sustain dots land on a target note in the next bar
- **THEN** the whole unit is skipped

### Requirement: What the moved note carries

The moved note SHALL copy from the source note:

- the pitch (degree, octave, accidental) of the extracted line
- the duration and tuplet
- the articulations

The tie SHALL be copied only when the source note's tie target also moves with the same pitch. Slurs, lyrics and chords SHALL NOT be copied. The source note SHALL keep its own tie, slurs, articulations and lyrics.

#### Scenario: Lyrics stay

- **WHEN** a split Soprano note with a syllable is extracted
- **THEN** Soprano keeps the syllable and the Alto note has none

#### Scenario: Tie kept for a tied pair

- **WHEN** a tied split note and the note it ties to both have the same last-line pitch, and both units move
- **THEN** the Alto copy is tied too

#### Scenario: Tie dropped when the pitch changes

- **WHEN** a tied split note's tie target has a different last-line pitch
- **THEN** the Alto copy is not tied

### Requirement: Copy unison notes

The dialog SHALL offer a **Copy unison notes** checkbox, checked by default. A **phrase** is a run of the source's notes and dots between two rests, crossing barlines.

When the box is checked, an unsplit note SHALL be copied to the target as a **unison** when its phrase holds at least one split note in scope.

- The unit is the note and its sustain dots, the same as for a split note.
- The target gets the note's own pitch.
- The source note SHALL stay unchanged.
- Unison units SHALL follow the same free-slot and copy rules as split notes.

When the box is unchecked, unsplit notes SHALL be left alone.

#### Scenario: Unison inside a split phrase

- **WHEN** a raw-import part `Soprano voice 1` has bar 32 `2[5_] 1[5_] 0 5_ 1[5_]` and the box is checked
- **THEN** the target gets `5_ 5_ 0 5_ 5_` in bar 32, and the source's lone `5_` is unchanged

#### Scenario: Solo phrase stays solo

- **WHEN** a phrase of `Bass voice 1` in bar 13 has no split note
- **THEN** none of its notes are copied, whether or not the box is checked

#### Scenario: Box unchecked

- **WHEN** the box is unchecked
- **THEN** only last voice lines of split notes move, and bar 32's lone `5_` leaves a rest in the target

#### Scenario: Tied unison

- **WHEN** a unison note is tied to a split note, and the split note's last line has the same pitch
- **THEN** the target copy is tied, following the same tie rule as split notes

### Requirement: Extraction scope

The dialog SHALL offer two scopes:

- **Whole part.** This is the default.
- **Selected bars only.** It is available only when a range selection exists. It covers the bars the selection touches.

A unit SHALL be in scope when its split note is in scope, even if its sustain dots run past the scope.

#### Scenario: Selected bars

- **WHEN** bars 75–80 are selected and the user picks "Selected bars only"
- **THEN** only split notes in bars 75–80 are considered

#### Scenario: No selection

- **WHEN** there is no range selection
- **THEN** "Selected bars only" is disabled and "Whole part" is chosen

### Requirement: Preview and result

Before confirming, the dialog SHALL show:

- how many split pitches will move
- how many unison notes will be copied, when Copy unison notes is checked
- how many split pitches will be skipped (they stay stacked on the source)
- the first five bar numbers with a skipped split pitch

A unison that doesn't fit SHALL NOT count as skipped. The source keeps that note anyway, so nothing is lost.

The preview SHALL update when the target, scope or checkbox changes. The confirm button SHALL be disabled when nothing would move. Confirming SHALL apply the whole extraction as one undo step. It SHALL then show a toast with the moved and skipped counts.

#### Scenario: Preview counts

- **WHEN** 61 units fit and 3 are blocked in bars 90 and 94
- **THEN** the dialog shows 61 to move and 3 skipped in bars 90, 94

#### Scenario: Raw import preview

- **WHEN** the dialog opens for `Soprano voice 1` in `sample/I Give You Praise (raw import result).fonata` with the target `Soprano voice 2`
- **THEN** it shows 205 split pitches to move and 0 skipped

#### Scenario: Busy target under a unison

- **WHEN** an unsplit note in a split phrase sits over a target note (raw import bar 90: `Soprano voice 2` has its own `6 . 5#`)
- **THEN** the unison is not copied, the target note is unchanged, and the skipped count doesn't include it

#### Scenario: Nothing to move

- **WHEN** the source part has no split notes in scope, or every unit is blocked
- **THEN** the confirm button is disabled, the dialog says why, and no new part is created

#### Scenario: One undo

- **WHEN** the user confirms and then presses undo once
- **THEN** the source and target parts are back exactly as before
