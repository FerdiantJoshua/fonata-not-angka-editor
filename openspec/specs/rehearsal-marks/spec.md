# rehearsal-marks Specification

## Purpose
Rehearsal marks: short boxed labels (A, B, C or numbers) at the start of a measure, so musicians can name a section, drawn above everything else in the row.

## Requirements

### Requirement: Rehearsal mark is a measure-anchored annotation

A rehearsal mark SHALL be stored as an annotation of type `"rehearsal"` that applies to all parts and is anchored to a measure, not to a note or a span. A measure SHALL hold at most one rehearsal mark.

#### Scenario: Stored shape

- **WHEN** the user adds a rehearsal mark `A` at measure 9
- **THEN** the score's annotations gain one `"rehearsal"` entry with value `A` at measure index 8, applying to all parts, with no note and no end note

### Requirement: Rehearsal mark is added from the annotation toolbar

In annotation mode, the toolbar SHALL offer a Rehearsal mark button. Pressing it SHALL add a rehearsal mark at the measure under the annotation cursor, whatever band the cursor is in, and select it so its text can be edited in the properties panel. If that measure already has a rehearsal mark, the button SHALL select the existing mark instead. There is no keyboard shortcut.

#### Scenario: Add from the toolbar

- **WHEN** the annotation cursor is in the alto band in measure 17 and the user presses the Rehearsal mark button
- **THEN** measure 17 gains a rehearsal mark applying to all parts, and it is selected in the panel

#### Scenario: Second press selects the existing mark

- **WHEN** measure 17 already has mark `C` and the user presses the button again there
- **THEN** no second mark is created and `C` is selected

### Requirement: Rehearsal mark text is 1 to 4 characters

A rehearsal mark's text SHALL be 1 to 4 characters long. The properties panel SHALL not accept more than 4 characters. Clearing the text to empty SHALL keep the previous text. The text presets offered for other text annotations SHALL NOT be shown for a rehearsal mark.

#### Scenario: Fifth character refused

- **WHEN** a mark's text is `Bri1` and the user types another character
- **THEN** the text stays `Bri1`

#### Scenario: Empty text is not stored

- **WHEN** the user deletes every character of a mark's text and leaves the field
- **THEN** the mark keeps its previous text

### Requirement: New mark text follows the previous mark

A new rehearsal mark's text SHALL be suggested from the closest earlier rehearsal mark in measure order:
- after a letter sequence, the next one (`A` then `B`, `Z` then `AA`),
- after a number, the next number,
- after any other text, or with no earlier mark, `A`.

Existing marks SHALL never be renumbered.

#### Scenario: Next letter

- **WHEN** marks `A` and `B` exist at measures 1 and 9 and the user adds a mark at measure 17
- **THEN** the new mark's text is `C`

#### Scenario: Inserting between marks

- **WHEN** marks `A` (measure 1) and `B` (measure 17) exist and the user adds a mark at measure 9
- **THEN** the new mark's text is `B`, and the mark at measure 17 stays `B`

#### Scenario: Numbers continue as numbers

- **WHEN** the closest earlier mark is `12`
- **THEN** the new mark's text is `13`

### Requirement: Rehearsal band is the top of the row

A row SHALL reserve a rehearsal band when any of its measures has a rehearsal mark. The rehearsal band SHALL be the topmost band of the row, above the key/meter-change label band. A row without rehearsal marks SHALL reserve no height for it.

#### Scenario: Above a key change

- **WHEN** a measure at the start of a row has both a rehearsal mark and a key change
- **THEN** the rehearsal mark is drawn above the key change label, without overlap

#### Scenario: No mark, no height

- **WHEN** a row has no rehearsal marks
- **THEN** the row's height is the same as before this feature

### Requirement: Rehearsal mark is drawn boxed at the measure's left edge

A rehearsal mark SHALL be drawn in bold text inside a rectangular border, with its left edge just right of the measure's left barline, at the same horizontal position as a segno. It SHALL claim no horizontal layout space, so measure widths are unchanged. It SHALL be drawn identically on screen and in print.

#### Scenario: Same x as a segno, different band

- **WHEN** a measure has both a rehearsal mark and a segno
- **THEN** both start at the same horizontal position, with the boxed mark above and the segno lower in the system annotation band, not overlapping

### Requirement: Rehearsal marks do not affect bar numbers

A rehearsal mark SHALL NOT hide, move or resize the bar-number box. Only the score's show-bar-numbers setting decides whether bar numbers are drawn.

#### Scenario: Both boxes at a row start

- **WHEN** a row starts with a measure that has rehearsal mark `B` and bar numbers are on
- **THEN** the bar-number box is drawn left of the barline and the `B` box right of it

### Requirement: Rehearsal marks are selected and deleted like other annotations

Clicking a rehearsal mark SHALL select it and enter annotation mode, as for other annotations. With a rehearsal mark selected, `Delete` or `Backspace` SHALL remove it as one undo step. Dragging a rehearsal mark SHALL NOT move it.

#### Scenario: Delete a mark

- **WHEN** rehearsal mark `B` is selected and the user presses `Delete`
- **THEN** the mark is removed, and one undo restores it
