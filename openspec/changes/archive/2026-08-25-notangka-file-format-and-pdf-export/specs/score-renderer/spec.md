# score-renderer — Delta Spec

## MODIFIED Requirements

### Requirement: Barline renderer — vertical lines across all visible parts

Barlines SHALL span from `row.partTops[firstVisiblePartId]` to `row.partTops[lastVisiblePartId] + voiceRowHeight`.

- Normal: single `<line>`, stroke `#1a1a1a`, stroke-width 1.
- Double: two parallel `<line>`, 2px apart.
- Final: thin + thick (stroke-width 3), 3px apart.
- Repeat open/close: thick line + dots.

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- Bar 1 is always shown. Subsequent system rows show their starting measure number (1-based).
- Bar number boxes SHALL be drawn only when `score.displaySettings.showBarNumbers` is true. When it is false, no bar number box is drawn on any row, and the horizontal space the boxes would have occupied SHALL be reclaimed by the score content rather than left blank — so turning bar numbers off widens the usable measure area rather than leaving a gap.
- The setting applies identically on screen and in print, preserving WYSIWYG.

#### Scenario: Barline spans all visible part rows
- **WHEN** two parts are visible
- **THEN** the barline `<line>` starts at the top of the first part's row and ends at the bottom of the second

#### Scenario: Normal barline is a single vertical line
- **WHEN** a measure has `barlineEnd: "normal"`
- **THEN** one `<line>` is drawn at the end of the measure

#### Scenario: Final barline is thin + thick
- **WHEN** a measure has `barlineEnd: "final"`
- **THEN** two `<line>` elements are drawn: one with stroke-width 1 and one with stroke-width 3

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins and `showBarNumbers` is true
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

#### Scenario: Bar numbers hidden when the setting is off
- **WHEN** `score.displaySettings.showBarNumbers` is false
- **THEN** no bar number box is drawn on any system row

#### Scenario: Hiding bar numbers reclaims the space
- **WHEN** `showBarNumbers` is switched from true to false
- **THEN** measure content shifts left to use the reclaimed width, leaving no empty gutter

#### Scenario: Setting applies in print
- **WHEN** `showBarNumbers` is false and the score is printed
- **THEN** the printed output also has no bar number boxes
