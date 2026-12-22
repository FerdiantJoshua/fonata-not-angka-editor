# mid-bar-break Specification

## Purpose
Lets a system row or a page end inside a bar while the bar stays one bar for numbering, validation and export. A broken bar is drawn as two pieces: the **head** (before the break) and the **tail** (after it).

## Requirements

### Requirement: Mid-bar breaks are stored on the score

The score SHALL store mid-bar breaks as a list, separate from the forced line breaks and page breaks between bars. Each entry SHALL hold the bar it belongs to, its distance from the bar's start in whole eighth notes, its kind (line or page), and its barline (none, normal, double, final, heavy or double heavy). A bar SHALL have at most one entry.

#### Scenario: Break after three beats of a 4/4 bar

- **WHEN** the user adds a line break after the third quarter beat of bar 8
- **THEN** one entry is stored for bar 8 at 6 eighths, kind line, barline none
- **AND** the number of bars and every bar's notes are unchanged

#### Scenario: Save and reopen

- **WHEN** a score with a mid-bar page break and a double barline is saved and reopened
- **THEN** the break has the same bar, position, kind and barline

#### Scenario: File from before 3.11

- **WHEN** a file saved at version `3.10` or older (same MAJOR) is opened
- **THEN** it loads with no migration step and has no mid-bar breaks

### Requirement: Stored mid-bar breaks are checked on load

On load, each entry SHALL point to an existing bar, have a whole eighth-note position of at least 1, and have a known kind and barline. No two entries SHALL share a bar. Anything else SHALL fail schema validation under the two-tier failure model. A position past the bar's end SHALL NOT fail validation, because a later meter edit can cause it.

#### Scenario: Two breaks in one bar

- **WHEN** a file has two mid-bar breaks on the same bar
- **THEN** schema validation fails for that score

#### Scenario: Break past the last bar

- **WHEN** a file has a mid-bar break whose bar index equals the bar count
- **THEN** schema validation fails for that score

### Requirement: Where a mid-bar break is allowed

A break SHALL be allowed only when all of these hold: it falls strictly inside the bar, it falls on an eighth-note boundary, it is not inside a tuplet in any part, and no note, rest or dot in any part or voice starts before it and ends after it. Hidden parts SHALL count. A collapsed multi-rest SHALL NOT take a break.

#### Scenario: Quarter boundary in 4/4

- **WHEN** every part of a 4/4 bar has a note boundary after beat 3 and the user adds a break there
- **THEN** the break is added

#### Scenario: Eighth boundary in 6/8

- **WHEN** every part of a 6/8 bar has a note boundary after the fifth eighth and the user adds a break there
- **THEN** the break is added

#### Scenario: Sixteenth boundary

- **WHEN** the user tries to add a break after the first sixteenth of a beat
- **THEN** nothing changes and a toast says to pick a note that ends on a full eighth or quarter

#### Scenario: Inside a triplet

- **WHEN** the user tries to add a break after the second note of a triplet
- **THEN** nothing changes and a toast names the part with the tuplet and says to break after its last note

#### Scenario: Second break in the bar

- **WHEN** a bar already has a mid-bar break and the user tries to add one after a different note
- **THEN** nothing changes and a toast says a bar can have only one break and how to remove the current one

### Requirement: Rests and held notes in the way of a break

When only rests run across the chosen position, adding the break SHALL split them there. When a note or dot runs across it, the break SHALL NOT be added at first: a toast SHALL name every such part, say why, and offer "Split and break". Choosing it SHALL turn each such note into a shorter note plus sustain dots, and add the break. Lyrics, slurs, ties and articulations SHALL stay on the note. Splitting and adding the break SHALL be one undo step. Notes in a tuplet SHALL NOT be split.

#### Scenario: An empty part has a quarter rest there

- **WHEN** the user adds a break after the first eighth of a bar and the Bass has a quarter rest on beat 1
- **THEN** the break is added and the Bass has two eighth rests on beat 1

#### Scenario: Another part holds a note

- **WHEN** the user adds a break after the first eighth of the Soprano while the Tenor has a quarter on beat 1
- **THEN** nothing changes yet, and a toast says the Tenor is still holding a note and offers "Split and break"

#### Scenario: The user accepts the split

- **WHEN** the user then presses "Split and break"
- **THEN** the Tenor's quarter becomes an eighth note plus an eighth dot, and the break is added
- **AND** one `Ctrl+Z` undoes both

### Requirement: Adding, changing and removing a mid-bar break

Adding, removing, switching kind and changing the barline SHALL each be one undo step. A new break SHALL have no barline. Switching between line and page SHALL keep the barline. Removing a break SHALL remove its barline too.

#### Scenario: Line break becomes a page break

- **WHEN** a mid-bar line break with a double barline exists and the user chooses "Force page break after this note" on the same note
- **THEN** the break becomes a page break and keeps the double barline

#### Scenario: Undo a removal

- **WHEN** the user removes a mid-bar break with a double barline and presses `Ctrl+Z`
- **THEN** the break is back with its double barline

### Requirement: A mid-bar break ends the row or page

The head SHALL end its row. The tail SHALL start the next row. For a page break the tail's row SHALL also start a new page. In pageless view a page break SHALL act as a line break. Each note, lyric syllable and chord SHALL be drawn once, in the piece that holds it. Notes on the two sides of a break SHALL NOT share an overline.

#### Scenario: Notes are split between two rows

- **WHEN** a 4/4 bar `5 5 0 5_ 5_` has a line break after the `0`
- **THEN** `5 5 0` ends one row and `5_ 5_` starts the next

#### Scenario: Mid-bar page break

- **WHEN** the same bar has a page break after the `0` and the page has room for more rows
- **THEN** `5_ 5_` starts the first row of the next page

#### Scenario: Slur, tie or hyphen across the break

- **WHEN** a slur, tie or lyric hyphen starts in the head and ends in the tail
- **THEN** it is split between the two rows exactly as across a break between bars

#### Scenario: Break inside a beamed pair

- **WHEN** a break falls between two eighths of one beat
- **THEN** each eighth draws its own overline on its own row

### Requirement: Each row reserves space only for its own piece

Row height, shown lyric verses and hide-when-empty parts SHALL be decided from the notes and marks in that row's piece, not from the whole bar.

#### Scenario: Verses exist only in the tail

- **WHEN** a part hides empty verses, the head has verse 1 only, and the tail has verses 1 to 4
- **THEN** the head's row reserves one lyric line and the tail's row reserves four

#### Scenario: Part is empty in the head only

- **WHEN** a hide-when-empty part has only rests in its row up to the break, and notes in the tail
- **THEN** the part is hidden in the head's row and shown in the tail's row
- **AND** the cursor can still reach the part's notes in the tail

### Requirement: Barline at a mid-bar break

The head's right edge SHALL draw the break's chosen barline, or nothing for None. The bar's own barline, repeat end and repeat count SHALL be drawn only at the tail's right edge. A repeat start SHALL be drawn only at the head's left edge. The tail's row SHALL open with the plain thin line every row opens with.

#### Scenario: Default break

- **WHEN** a break has barline None
- **THEN** the head's row ends with no barline and the next row opens with a thin line

#### Scenario: Section change inside a bar

- **WHEN** the user sets the break's barline to Double
- **THEN** the head's row ends with a double barline, on screen and in print

#### Scenario: Bar that ends a repeat

- **WHEN** a bar with a repeat end has a mid-bar break
- **THEN** the repeat end is drawn once, at the tail's right edge

### Requirement: Bar-level marks are drawn once

The key and meter change label, rehearsal mark, segno and coda SHALL be drawn over the head. Right-aligned navigation marks SHALL be drawn over the tail. A volta that covers the bar SHALL cover both pieces and split at the row break as it does today.

#### Scenario: Key change on a broken bar

- **WHEN** a bar with a key change has a mid-bar break
- **THEN** the key label appears once, over the head

#### Scenario: Fine on a broken bar

- **WHEN** a bar marked `Fine` has a mid-bar break
- **THEN** `Fine` appears once, at the tail's right edge

### Requirement: A broken bar counts as one bar

Bar numbers, validation and every "bar N" text SHALL count a broken bar once. With bar numbers on, a row that starts with a tail SHALL show that bar's number in brackets. For the bars-per-row limit, a head SHALL count as one bar and a tail SHALL count as none, like a pickup bar.

#### Scenario: Numbers around a break

- **WHEN** bar 8 is broken and its tail starts a row
- **THEN** that row's number box shows `(8)` and the next full bar is bar 9

#### Scenario: Bars per row

- **WHEN** the limit is 4 bars per row and a row starts with a tail
- **THEN** the row can hold the tail plus 4 bars

#### Scenario: Broken bar is still valid

- **WHEN** a complete 4/4 bar gets a mid-bar break
- **THEN** no invalid-bar border appears

### Requirement: Mid-bar break markers

Each break SHALL show a screen-only marker at the end of the head's row: `¦↵` for a line break, `¦⤓` for a page break. Markers SHALL NOT print and SHALL NOT take layout space. Clicking a marker SHALL remove the break and SHALL NOT move the cursor.

#### Scenario: Remove by clicking

- **WHEN** the user clicks a `¦↵` marker
- **THEN** the bar is drawn in one piece again, and `Ctrl+Z` restores the break

#### Scenario: Printing

- **WHEN** the user prints a score with mid-bar breaks
- **THEN** no marker appears

### Requirement: A break that stops being allowed is ignored, not deleted

When a later edit makes a stored break not allowed, the bar SHALL be drawn in one piece and the break SHALL stay stored. Its marker SHALL show in the warning colour at the bar's right edge and stay clickable to remove. When the break is allowed again, it SHALL take effect again.

#### Scenario: A longer note crosses the break

- **WHEN** a break sits between two eighths and the user replaces them with one quarter
- **THEN** the bar is drawn in one piece with a warning marker

#### Scenario: Undo brings it back

- **WHEN** the user then presses `Ctrl+Z`
- **THEN** the break takes effect again

### Requirement: Bar and part edits keep mid-bar breaks in step

Inserting, deleting or duplicating bars SHALL move later mid-bar breaks with their bars. Deleting a bar SHALL delete its break. The copy made by duplicating a bar SHALL have no break. Collapsing a range that holds a mid-bar break SHALL be rejected like any other structural mark. A newly added part SHALL get rests that end at each existing break.

#### Scenario: Insert a bar earlier

- **WHEN** bar 8 has a mid-bar break and a bar is inserted after bar 3
- **THEN** the break is now on bar 9 at the same position

#### Scenario: Delete the broken bar

- **WHEN** the bar with the break is deleted
- **THEN** its break is gone and later breaks move back by one bar

#### Scenario: Add a part

- **WHEN** a break sits on an off-beat eighth and the user adds a part
- **THEN** the break still takes effect
