# Spec Delta

## ADDED Requirements

### Requirement: Split pitches stack around the part baseline

A note's voice lines SHALL be drawn as a vertical stack centred on the part's normal note baseline, at the note's own x:

- 2 lines: line 1 half a line step above the baseline, line 2 half a line step below.
- 3 lines: line 1 one line step above, line 2 on the baseline, line 3 one line step below.

Each line SHALL draw its own numeral, octave dots and accidental. A note with one line SHALL stay on the baseline, also when other notes in the same row are split. The line step SHALL be the same for every stack of one part in one row, and large enough that octave dots between two lines never touch either numeral.

#### Scenario: Two lines

- **WHEN** a note has pitches `5` and `3`
- **THEN** `5` is drawn half a step above the part baseline and `3` half a step below, at the same x

#### Scenario: Three lines

- **WHEN** a note has pitches `5`, `3` and `1`
- **THEN** `3` is on the part baseline, `5` one step above and `1` one step below

#### Scenario: Neighbours do not move

- **WHEN** a row contains one split note among unsplit notes of the same part
- **THEN** the unsplit notes are drawn on the part baseline, exactly where they would be with no split in the row

#### Scenario: Inner octave dots fit

- **WHEN** line 1 has a dot below and line 2 has a dot above
- **THEN** both dots are drawn between the two numerals without touching each other or a numeral

### Requirement: Note-level marks are drawn once per stack

Overlines, articulations and tuplet brackets SHALL be drawn once for a split note, above its top line. An overline group that contains a split note SHALL be drawn as one straight line at the height of the tallest note in the group. Slurs and ties SHALL be drawn once per note: an `above` slur anchors above the top line, a `below` slur anchors below the bottom line.

#### Scenario: One overline for the stack

- **WHEN** an eighth note has two voice lines
- **THEN** one overline is drawn above the top numeral and none between the numerals

#### Scenario: Beam over split and unsplit notes

- **WHEN** two beamed eighth notes are an unsplit note and a two-line note
- **THEN** their shared overline is one straight line, above the two-line note's top numeral

#### Scenario: Below slur clears the bottom line

- **WHEN** a `below` slur ends on a two-line note
- **THEN** its endpoint sits below the bottom numeral and that numeral's lower octave dots

### Requirement: Part band grows only in rows with a split

A row SHALL reserve extra height above and below a part's baseline only when that part has a split note in that row. The extra height SHALL cover the tallest stack of that part in that row. Lyrics SHALL sit below the bottom line, and annotation bands above the top line, with their usual clearances. A row with no split note SHALL be pixel-identical to the same row before this feature. The reservation SHALL be the same on screen and in print.

#### Scenario: Unsplit rows are unchanged

- **WHEN** a score has a split note only in row 3
- **THEN** every other row has the same part tops, baselines and height as without the split

#### Scenario: Lyrics clear the stack

- **WHEN** a part with lyrics has a three-line note in a row
- **THEN** that row's lyric band starts below the lowest numeral of the stack, and the next part starts below the lyrics

#### Scenario: Other parts in the row are pushed, not squeezed

- **WHEN** the soprano has a split note in a row and the alto does not
- **THEN** the alto's band in that row keeps its own height and starts lower by the soprano's extra height

### Requirement: Cursor and selection show the voice line

The cursor SHALL be drawn on its voice line. When it rests on an empty line (the next line that could be added), it SHALL be drawn where that line's numeral would appear, without moving any other content. A range selection highlight SHALL cover the whole stack of each selected note.

#### Scenario: Cursor on line 2

- **WHEN** the cursor is on line 2 of a two-line note
- **THEN** the cursor mark is drawn at the lower numeral, not the upper one

#### Scenario: Cursor on an empty line

- **WHEN** the cursor rests on the empty line 2 of an unsplit note
- **THEN** the cursor mark is drawn below the note's numeral and no row changes height

#### Scenario: Selection covers the stack

- **WHEN** a range selection includes a three-line note
- **THEN** the highlight covers all three numerals
