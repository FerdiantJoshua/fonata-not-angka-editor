# Spec Delta

## MODIFIED Requirements

### Requirement: Barline renderer — vertical lines across all visible parts

Barlines SHALL span from `row.partTops[firstVisiblePartId]` to `row.partTops[lastVisiblePartId] + voiceRowHeight`, where the first and last part are taken from **that row's part set** (see "Each row has its own set of shown parts"). A part hidden in a row does not extend that row's barlines.

- Normal: single `<line>`, stroke `#1a1a1a`, stroke-width 1.
- Double: two parallel `<line>`, 2px apart.
- Final: thin + thick (stroke-width 3), 3px apart.
- Repeat open/close: thick line + dots.

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- The box SHALL NOT reserve vertical space of its own. It sits in the left gutter, where nothing else is drawn at that height, so it shares height with the row's top bands (key/meter-change label band, volta band, system annotation band, and the first part's annotation band):
  - The height reserved above the first part's note content (numerals, octave dots and articulations) SHALL be the larger of the box height and the combined band height, not their sum.
  - The bands SHALL sit at the bottom of that reserved region, directly above the notes, keeping their current distance to the notes.
  - The box SHALL sit at the top of that reserved region. So when the bands are at least as tall as the box, the box's top is level with the top of the highest band. When they are shorter, or absent, the box's bottom rests on the first part's note content.
  - The box SHALL never extend below the top of the first part's note content.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- The first row always shows its number. Every row shows its starting bar's display number: 1-based (`index + 1`) normally, 0-based (`index`) when the score has a pickup (bar 0 has a non-null `partialLength`). So with a pickup the first row shows 0. The same display number SHALL be used everywhere a bar number appears (see the anacrusis capability).
- Bar number boxes SHALL be drawn only when `score.displaySettings.showBarNumbers` is true. When it is false, no bar number box is drawn on any row, and the horizontal space the boxes would have occupied SHALL be reclaimed by the score content rather than left blank — so turning bar numbers off widens the usable measure area rather than leaving a gap.
- The setting applies identically on screen and in print, preserving WYSIWYG.

#### Scenario: Barline spans all visible part rows
- **WHEN** two parts are visible
- **THEN** the barline `<line>` starts at the top of the first part's row and ends at the bottom of the second

#### Scenario: Barline spans only the row's shown parts
- **WHEN** Soprano, Alto and Bass are visible and Bass is hidden in row 3
- **THEN** row 3's barlines end at the bottom of Alto's band

#### Scenario: Normal barline is a single vertical line
- **WHEN** a measure has `barlineEnd: "normal"`
- **THEN** one `<line>` is drawn at the end of the measure

#### Scenario: Final barline is thin + thick
- **WHEN** a measure has `barlineEnd: "final"`
- **THEN** two `<line>` elements are drawn: one with stroke-width 1 and one with stroke-width 3

#### Scenario: Box is level with the top-most annotation
- **WHEN** a row has a volta band and a system annotation band, together at least as tall as the box, and bar numbers are shown
- **THEN** the bar-number box's top is level with the volta band's top, and the row is no taller than the same row with bar numbers hidden

#### Scenario: A short band does not push the box into the notes
- **WHEN** a row's only top band is the first part's single-line `mf` dynamic, shorter than the box
- **THEN** the box's bottom rests on the first part's note content, the `mf` sits in its usual place above its note, and the box does not overlap the notes

#### Scenario: Box sits above the notes when the row has no annotations
- **WHEN** a row has no key/meter label, no volta, and no annotations, and bar numbers are shown
- **THEN** the bar-number box sits directly above the first part's notes and articulations without overlapping them, and the row reserves only the box height above that content

#### Scenario: Box does not add to a tall band stack
- **WHEN** a row has a volta band and a system annotation band whose combined height exceeds the box height
- **THEN** the height above the first part's notes equals the band stack alone; the box adds nothing

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins and `showBarNumbers` is true
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

#### Scenario: Pickup shifts the numbering
- **WHEN** bar 0 has a non-null `partialLength`, row 0 starts at bar 0, and row 1 starts at bar index 4
- **THEN** row 0's box shows 0 and row 1's box shows 4

#### Scenario: Bar numbers hidden when the setting is off
- **WHEN** `score.displaySettings.showBarNumbers` is false
- **THEN** no bar number box is drawn on any system row

#### Scenario: Hiding bar numbers reclaims the space
- **WHEN** `showBarNumbers` is switched from true to false
- **THEN** measure content shifts left to use the reclaimed width, leaving no empty gutter

#### Scenario: Setting applies in print
- **WHEN** `showBarNumbers` is false and the score is printed
- **THEN** the printed output also has no bar number boxes
