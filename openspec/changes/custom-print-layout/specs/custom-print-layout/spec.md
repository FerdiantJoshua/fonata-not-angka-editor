# Spec Delta

## Purpose

Lets the user adjust how a score is laid out on paper: row width, barline alignment, verse numbers, labels, header line and row spacing. The settings are chosen in a dialog before printing and never change the editing canvas.

## ADDED Requirements

### Requirement: Print dialog

"Print / Export PDF" in the File menu and the top bar's Export PDF button SHALL open a print dialog. It SHALL have a main switch "Custom layout" and six toggles under it: Stretch rows to the page width, Line up barlines, Verse numbers, Hide part labels, Key and tempo on one line, Fill page height. The toggles SHALL be disabled while the main switch is off. Print SHALL open the browser's print flow. Cancel SHALL change nothing.

#### Scenario: First use on a score

- **WHEN** the user opens the dialog on a score with no saved print settings
- **THEN** Custom layout is off and all six toggles are on but disabled

#### Scenario: Print with the layout off

- **WHEN** the user presses Print without touching anything
- **THEN** the output is the same as before this feature existed

#### Scenario: Cancel

- **WHEN** the user turns Custom layout on and presses Cancel
- **THEN** nothing prints and the saved settings are unchanged

### Requirement: Print settings are saved with the score

Pressing Print SHALL store the main switch and the six toggles in `exportPrefs.pdf`. They SHALL survive save, open, reload and File → Recent, and New Score SHALL clear them. A missing or bad value SHALL fall back to its default without failing the open. Other `exportPrefs` keys SHALL be kept. Storing changed settings SHALL mark the score unsaved. The format version SHALL NOT change.

#### Scenario: Second print

- **WHEN** the user prints with Custom layout on and Fill page height off, then opens the dialog again
- **THEN** both settings are as they were left

#### Scenario: Bad value in the file

- **WHEN** a file's stored Fill page height setting is the text `"yes"`
- **THEN** the file opens without a warning and that toggle is on

#### Scenario: Printing with unchanged settings

- **WHEN** the user prints without changing any setting
- **THEN** the score is not marked unsaved

### Requirement: Browser print shortcut uses the saved settings

Printing with the browser's own shortcut SHALL skip the dialog and use the score's saved settings.

#### Scenario: Ctrl+P on a score with Custom layout on

- **WHEN** a score was last printed with Custom layout on and the user presses `Ctrl+P`
- **THEN** the print preview shows the custom layout

#### Scenario: Ctrl+P on an old score

- **WHEN** a score has no saved print settings and the user presses `Ctrl+P`
- **THEN** the print preview shows today's layout

### Requirement: The custom layout exists only while printing

The canvas SHALL look the same whether Custom layout is on or off. With it on, each printed row SHALL hold the same bars as on the canvas in page view, and each printed page SHALL hold the same rows.

#### Scenario: Canvas after printing

- **WHEN** the user prints with Custom layout on and closes the browser's print dialog
- **THEN** the canvas shows the normal layout

#### Scenario: Same rows and pages

- **WHEN** a three-page score is printed with every toggle on
- **THEN** every row and every page starts with the same bar as in page view

### Requirement: Stretch rows to the page width

With this toggle on, a row SHALL be widened to end at the right margin, sharing the extra width between note slots in proportion to their width. The last row of the score SHALL keep its natural width, unless Line up barlines places it in a group of two or more rows. A row SHALL never be narrowed.

#### Scenario: Short row in the middle

- **WHEN** a row other than the last fills 70% of the width
- **THEN** its closing barline prints at the right margin

#### Scenario: Last row on its own

- **WHEN** the last row has a different number of columns from the row above it
- **THEN** it prints at its natural width

#### Scenario: Notes of different parts stay in line

- **WHEN** a stretched row has four parts
- **THEN** notes that sound together are still in one vertical line

### Requirement: Line up barlines

With this toggle on, neighbouring rows with the same number of columns SHALL form a group, and column N SHALL have the same width in every row of the group. A column is one bar, one piece of a bar split by a mid-bar break, or one collapsed multi-rest.

#### Scenario: Four rows of two bars

- **WHEN** four rows in a row each hold two bars
- **THEN** the middle barline prints at the same horizontal position in all four

#### Scenario: Rows that start mid-bar

- **WHEN** four rows each hold a one-beat tail, a full bar and a three-beat head
- **THEN** all three columns line up across the four rows

#### Scenario: One bar is too wide

- **WHEN** giving every row the group's widest columns would pass the right margin
- **THEN** that group is not lined up, its rows follow the stretch rule one by one, and no bar moves to another row

### Requirement: Where a barline group ends

A group SHALL also end after a row whose closing barline is anything other than Normal or None, after a row that ends with a repeat end, and before a row that starts with a repeat start, key change or meter change. A mid-bar break's barline SHALL count as that row's closing barline.

#### Scenario: Refrain and verse

- **WHEN** the refrain's last row ends in a mid-bar break with a double barline and the verse rows below have the same number of columns
- **THEN** the refrain and the verse are lined up separately

### Requirement: Verse numbers

With this toggle on, a row where a part shows text in two or more verses SHALL print each of those verses' numbers, followed by a full stop, in bold at the lyric size. They SHALL stand in the space left of the row, right-aligned, each on its verse's line. Other rows SHALL print no verse numbers.

#### Scenario: Refrain, then four verses

- **WHEN** refrain rows have text in verse 1 only and the rows below have text in verses 1 to 4
- **THEN** the refrain rows print no numbers and the rows below print `1.` `2.` `3.` `4.`

#### Scenario: Part labels are shown

- **WHEN** Hide part labels is off and Verse numbers is on
- **THEN** the label prints level with the numerals and the numbers print below it, level with the lyrics

### Requirement: Hide part labels

With this toggle on, part labels SHALL NOT print, and part names SHALL stay unchanged in the score. When Verse numbers is off too, the label space SHALL be given to the rows if Stretch rows is on.

#### Scenario: One-voice hymn

- **WHEN** a score with one part named `V` is printed with this toggle on
- **THEN** no `V` prints, and the voice panel still shows `V`

### Requirement: Key and tempo on one line

With this toggle on, the key, meter, tempo and tempo text SHALL print on one line in that order, left-aligned under the credits. The rows on the first page SHALL move up by the freed line.

#### Scenario: Mazmur 90 header

- **WHEN** a score in Do = D, 4/4, tempo 72 with the tempo text `Intro 2 birama` is printed
- **THEN** one line reads `Do = D`, `4/4`, `♩ = 72`, `Intro 2 birama`

### Requirement: Fill page height

With this toggle on, each page's leftover height SHALL be shared equally between its rows, up to a fixed maximum gap. The last page of a score with more than one page SHALL NOT use a larger gap than the page before it. A page with one row, or with no leftover height, SHALL be unchanged.

#### Scenario: Nearly full page

- **WHEN** a page has eight rows and some height left over within the maximum gap
- **THEN** the last row ends at the bottom of the page's content area, just clear of the footer, and the gaps are equal

#### Scenario: Page with few rows

- **WHEN** a page has three rows and most of its height is empty
- **THEN** the gaps grow only to the maximum and the rest stays empty

### Requirement: Text above a row stays inside the right margin

With Custom layout on, a text annotation that would pass the right margin SHALL move left until it ends at the margin.

#### Scenario: Direction near the end of a row

- **WHEN** `Terakhir, tahan "lah" 3 ketuk` sits on the second-last note of a stretched row and is wider than the space left
- **THEN** it prints ending at the right margin
