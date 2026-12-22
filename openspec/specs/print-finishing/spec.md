# print-finishing Specification

## Purpose
Lets the user polish a finished score for paper: row width, barline alignment, row spacing, verse numbers, labels and the header line. The settings are part of the score, and the canvas shows them, so print still matches the canvas.

## Requirements

### Requirement: Print finishing settings are part of the score

The score's display settings SHALL include six on/off settings: Stretch rows to the page width, Line up barlines, Fill page height, Verse numbers, Hide part labels, Key and tempo on one line. Each SHALL be off by default and independent of the others. Changing one SHALL be one undo step and SHALL mark the score unsaved. A file without them SHALL load with all six off.

#### Scenario: Older file

- **WHEN** a file saved before these settings existed is opened
- **THEN** all six are off and the score looks as it did

#### Scenario: Save and reopen

- **WHEN** the user turns on two settings, saves and reopens the file
- **THEN** the same two are on

#### Scenario: Undo

- **WHEN** the user turns on Stretch rows and presses `Ctrl+Z`
- **THEN** it is off and the rows have their natural width again

### Requirement: The canvas shows print finishing at once

Turning a setting on or off SHALL update the canvas immediately, in page view and pageless view. Clicking, typing, selecting and dragging SHALL work the same with any combination on. Print SHALL match the canvas in page view. No setting SHALL move a bar to another row or a row to another page.

#### Scenario: Toggle and look

- **WHEN** the user turns on Line up barlines
- **THEN** the barlines on the canvas line up without any further step

#### Scenario: Clicking a note in a stretched row

- **WHEN** Stretch rows is on and the user clicks a note
- **THEN** the cursor lands on that note

#### Scenario: Same rows and pages

- **WHEN** the user turns on all six settings on a three-page score
- **THEN** every row and every page starts with the same bar as before

### Requirement: Score settings are grouped by when they are needed

The score settings panel SHALL show Zoom on top, then five sections in this order: Score Info, Music, Size & Spacing, Page & Rows, Print Finishing. The first two SHALL start open and the rest closed. Print Finishing SHALL say that these are final touches best left until the notes are done, SHALL offer Turn all on / Turn all off, and its heading SHALL show how many settings are on when any is. A section SHALL stay open or closed when the user selects a note and returns.

#### Scenario: First look

- **WHEN** the user opens Score settings for the first time
- **THEN** the six print finishing settings are not in view, but the Print Finishing heading is there, last

#### Scenario: Finding why a score looks different

- **WHEN** three print finishing settings are on and the section is closed
- **THEN** its heading shows `3 on`

#### Scenario: All at once

- **WHEN** the user presses Turn all on and then `Ctrl+Z`
- **THEN** all six go on, then all return to how they were

### Requirement: Stretch rows to the page width

With this toggle on, a row SHALL be widened to end at the right margin, sharing the extra width between note slots in proportion to their width. The last row of the score SHALL keep its natural width, unless Line up barlines places it in a group of two or more rows. A row SHALL never be narrowed.

#### Scenario: Short row in the middle

- **WHEN** a row other than the last fills 70% of the width
- **THEN** its closing barline is at the right margin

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

With this toggle on, a row where a part shows text in two or more verses SHALL show each of those verses' numbers, followed by a full stop, in bold at the lyric size. They SHALL stand in the space left of the row, right-aligned, each on its verse's line. Other rows SHALL show no verse numbers.

#### Scenario: Refrain, then four verses

- **WHEN** refrain rows have text in verse 1 only and the rows below have text in verses 1 to 4
- **THEN** the refrain rows print no numbers and the rows below print `1.` `2.` `3.` `4.`

#### Scenario: Part labels are shown

- **WHEN** Hide part labels is off and Verse numbers is on
- **THEN** the label prints level with the numerals and the numbers print below it, level with the lyrics

### Requirement: Hide part labels

With this toggle on, part labels SHALL NOT be drawn on the score, and part names SHALL stay unchanged in the score. When Verse numbers is off too, the label space SHALL be given to the rows if Stretch rows is on.

#### Scenario: One-voice hymn

- **WHEN** a score with one part named `V` has this toggle on
- **THEN** no `V` is drawn on the canvas or in print, and the voice panel still shows `V`

### Requirement: Key and tempo on one line

With this toggle on, the key, meter, tempo and tempo text SHALL print on one line in that order, left-aligned under the credits. The rows on the first page SHALL move up by the freed line.

#### Scenario: Mazmur 90 header

- **WHEN** a score in Do = D, 4/4, tempo 72 with the tempo text `Intro 2 birama` is printed
- **THEN** one line reads `Do = D`, `4/4`, `♩ = 72`, `Intro 2 birama`

### Requirement: Fill page height

With this toggle on, each page's leftover height SHALL be shared equally between its rows, up to a fixed maximum gap. The last page of a score with more than one page SHALL NOT use a larger gap than the page before it. A page with one row, or with no leftover height, SHALL be unchanged. In pageless view the toggle SHALL have no effect.

#### Scenario: Pageless view

- **WHEN** the user turns this toggle on in pageless view and then prints
- **THEN** the canvas doesn't change, and the printed pages are filled

#### Scenario: Nearly full page

- **WHEN** a page has eight rows and some height left over within the maximum gap
- **THEN** the last row ends at the bottom of the page's content area, just clear of the footer, and the gaps are equal

#### Scenario: Page with few rows

- **WHEN** a page has three rows and most of its height is empty
- **THEN** the gaps grow only to the maximum and the rest stays empty

### Requirement: Text above a row stays inside the right margin

With Stretch rows on, a text annotation that would pass the right margin SHALL move left until it ends at the margin.

#### Scenario: Direction near the end of a row

- **WHEN** `Terakhir, tahan "lah" 3 ketuk` sits on the second-last note of a stretched row and is wider than the space left
- **THEN** it prints ending at the right margin
